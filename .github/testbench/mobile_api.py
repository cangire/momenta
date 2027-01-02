"""Loopback UI fixture. The separate Supabase job verifies real transaction races."""

import json
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit


def uid(i):
    return f"00000000-0000-4000-8000-{i:012d}"


ME, PEER, GROUP, POLL, FIRST, SECOND, MESSAGE = map(uid, range(1, 8))
EMAIL = "reader@example.invalid"
USER = {
    "id": ME,
    "email": EMAIL,
    "role": "authenticated",
    "aud": "authenticated",
    "app_metadata": {"provider": "email"},
    "user_metadata": {},
    "identities": [{"provider": "email"}],
}
PROFILE = {
    "id": ME,
    "username": "reader",
    "display_name": "Reader",
    "avatar_url": None,
    "is_supporter": False,
}
OTHER = dict(PROFILE, id=PEER, username="deniz", display_name="Deniz")
NOW = datetime.now(timezone.utc).isoformat()
TOKEN = "fixture-only"
STEPS = ["login", "vote", "change", "withdraw", "send", "react", "replace", "delete"]


from urllib.parse import parse_qs


class FixtureResponse(Exception):
    """A planned negative test, separate from an invalid scenario."""

    def __init__(self, message, status=400):
        self.status = status
        super().__init__(message)


movies = [
    dict(
        id=f"movie-{500+i}",
        type="movie",
        title=title,
        genres=[genre],
        year=year,
        voteAverage=rating,
        voteCount=count,
        originalTitle=None,
        posterUrl=None,
    )
    for i, (title, genre, year, rating, count) in enumerate(
        [
            ("North", "Drama", 2020, 8, 10),
            ("South", "Drama", 2019, 9, 40),
            ("East", "Comedy", 2023, 8.2, 90),
            ("West", "Drama", 2024, 9.9, 2),
            ("Center", "Drama", 2022, 7.9, 100),
        ]
    )
]


def discover(data):
    results = [
        m
        for m in movies
        if (not data.get("genres") or m["genres"][0] in data["genres"])
        and (not data.get("yearFrom") or m["year"] >= data["yearFrom"])
        and (not data.get("yearTo") or m["year"] <= data["yearTo"])
        and (
            not data.get("minRating")
            or (m["voteAverage"] >= data["minRating"] and m["voteCount"] >= 10)
        )
    ]
    return dict(
        results=results,
        genreOptions=["Drama", "Comedy"],
        providerOptions=[],
        countryOptions=[],
        hasMore=False,
    )


class Story:
    def __init__(self):
        self.steps = []
        self.events = []
        self.history = []
        self.muted = []
        self.private = False
        self.hidden = []
        self.permission = "everyone"
        self.failed = False
        self.mine = None
        self.sent = None
        self.reaction = None

    def record(self, step):
        index = len(self.steps)
        if index >= len(STEPS) or STEPS[index] != step:
            raise ValueError("Unexpected transition: " + step)
        self.steps.append(step)
        print("Confirmed", step, flush=True)

    def card(self):
        options = []
        for key, title in [(FIRST, "Orion"), (SECOND, "Vega")]:
            voters = (["Deniz"] if key == SECOND else []) + (
                ["Reader"] if self.mine == key else []
            )
            options.append(
                {
                    "id": key,
                    "title": title,
                    "type": "music",
                    "year": None,
                    "posterUrl": None,
                    "votes": len(voters) if self.mine else None,
                    "voters": voters if self.mine else [],
                }
            )
        return {
            "id": POLL,
            "postId": None,
            "groupId": GROUP,
            "userId": PEER,
            "question": "Testbench Poll",
            "closesAt": "2099-01-01T00:00:00Z",
            "closed": False,
            "mine": self.mine,
            "revealed": bool(self.mine),
            "total": 1 + int(bool(self.mine)),
            "options": options,
        }

    def call(self, method, path, data, auth, query=None):
        if path == "/auth/v1/health":
            return {}
        if path == "/events":
            return self.events
        if path == "/verified":
            if (
                self.failed
                or self.steps != STEPS
                or self.mine
                or self.sent
                or self.reaction
            ):
                raise ValueError("Incomplete scenario")
            return self.steps
        if path == "/auth/v1/token":
            email = data.get("email")
            roles = {
                r + "@example.invalid": r
                for r in ["newprofile", "underage", "unknownage"]
            }
            expected = "reader27184" if email in roles else "Demo12345"
            if email not in [EMAIL, *roles] or data.get("password") != expected:
                raise ValueError("Unexpected fixture credentials")
            role = roles.get(email)
            if role:
                self.events.append("login-" + role)
            else:
                self.record("login")
            return {
                "user": USER,
                "access_token": role or TOKEN,
                "refresh_token": "demo-refresh",
                "expires_in": 3600,
                "token_type": "bearer",
            }
        if path == "/auth/v1/user":
            return USER
        if path in (
            "/auth/v1/signup",
            "/auth/v1/recover",
            "/auth/v1/resend",
            "/auth/v1/verify",
        ):
            self.events.append(path.rsplit("/", 1)[1])
            if path.endswith("/verify"):
                raise FixtureResponse("Token has expired or is invalid", 403)
            return USER if path.endswith("/signup") else {}
        if path == "/rest/v1/rpc/share_preview":
            code = data.get("p_id")
            if code == "offline":
                raise FixtureResponse("offline", 503)
            if code in ("valid", "full", "expired", "limit", "broken"):
                return dict(kind="group", name="Film Club", count=2)
            return None
        if path == "/rest/v1/rpc/join_chat_group":
            code = data["p_code"]
            self.events.append("join-" + code)
            if code == "valid":
                return GROUP
            raise FixtureResponse(
                dict(
                    full="group_full",
                    expired="invite_invalid",
                    limit="too_many",
                    broken="error",
                )[code]
            )
        if path == "/rest/v1/feedback":
            if method == "GET":
                return self.history
            if method == "POST":
                if data.get("body") != "DisplayProblem" or data.get("kind") != "bug":
                    raise ValueError("Wrong bug submission")
                if "feedback-offline" not in self.events:
                    self.events.append("feedback-offline")
                    raise FixtureResponse("offline")
                self.events.append("feedback-ok")
                self.history.append(
                    dict(data, id=uid(45), created_at=NOW, status="sent", reply=None)
                )
                return None
        if path == "/rest/v1/profiles" and method == "PATCH" and "display_name" in data:
            self.events.append("profile-offline")
            raise FixtureResponse("offline")
        if path == "/rest/v1/lists" and method == "POST":
            if data.get("title") != "Weekend":
                raise ValueError("Wrong list")
            self.events.append("list-offline")
            raise FixtureResponse("offline")
        if path == "/rest/v1/user_library" and method == "POST":
            if (
                len(data) != 2
                or {v["media_id"] for v in data} != {"movie-500", "movie-502"}
                or any(v["status"] != "planned" or "rating" in v for v in data)
            ):
                raise ValueError("Wrong selection")
            self.events.append("bulk-offline")
            raise FixtureResponse("offline")
        if path == "/functions/v1/community" and data.get("action") == "post":
            if data.get("body") != "ReadingGroup":
                raise ValueError("Wrong post")
            self.events.append("post-offline")
            raise FixtureResponse("Post rejected by fixture")
        if auth in ["Bearer newprofile", "Bearer underage", "Bearer unknownage"]:
            if path == "/rest/v1/profiles":
                return [] if auth == "Bearer newprofile" else [PROFILE]
            if path == "/rest/v1/age_checks":
                return [{"band": "under13"}] if auth == "Bearer underage" else []
            if path == "/rest/v1/rpc/username_status":
                return {"already_taken": "taken", "reserved_name": "reserved"}.get(
                    data.get("p"), "ok"
                )
            return []
        if auth != "Bearer " + TOKEN or not self.steps:
            if path in ("/functions/v1/suggestions", "/rest/v1/rpc/my_groups"):
                raise ValueError("Missing fixture session for " + path)
            return []
        if (
            path == "/rest/v1/user_library"
            and method == "GET"
            and query
            and "media_items" in query.get("select", [""])[0]
            and "or" not in query
            and query.get("user_id") == ["eq." + ME]
            and self.steps == STEPS
        ):
            return [
                dict(
                    media_id=uid(90 + i),
                    status=status,
                    updated_at=NOW,
                    added_at=NOW,
                    source="manual",
                    owned=False,
                    rating=None,
                    media_items=dict(
                        id=uid(90 + i),
                        title=title,
                        type=kind,
                        year=2020,
                        genres=[],
                        poster_url=None,
                        original_title=None,
                    ),
                )
                for i, (title, kind, status) in enumerate(
                    [("Harbor", "movie", "planned"), ("Summit", "book", "completed")]
                )
            ]
        if path == "/rest/v1/rpc/admin_access":
            return "code"
        if path == "/rest/v1/rpc/username_status":
            return {"already_taken": "taken", "reserved_name": "reserved"}.get(
                data.get("p"), "ok"
            )
        if path == "/rest/v1/rpc/my_profile_private":
            return [
                dict(
                    PROFILE,
                    comment_permission=self.permission,
                    is_private=self.private,
                    muted_push=self.muted,
                )
            ]
        if path == "/rest/v1/rpc/set_muted_push":
            if "push-error" not in self.events:
                self.events.append("push-error")
                raise FixtureResponse("offline")
            self.muted = data["p_kinds"]
            self.events.append("push-muted" if self.muted else "push-restored")
            return None
        if path == "/rest/v1/rpc/set_private_account":
            if "private-error" not in self.events:
                self.events.append("private-error")
                raise FixtureResponse("offline")
            self.private = data["p_private"]
            self.events.append("private" if self.private else "public")
            return None
        if path == "/rest/v1/profiles" and method == "PATCH" and "hidden_types" in data:
            self.hidden = data["hidden_types"]
            self.events.append("hidden" if self.hidden else "visible")
            return None
        if path == "/rest/v1/rpc/set_comment_permission":
            if data.get("p_value") not in ("followers", "everyone"):
                raise ValueError("Wrong permission")
            self.permission = data["p_value"]
            self.events.append("comments-" + self.permission)
            return None
        if path == "/rest/v1/rpc/create_chat_group":
            if data.get("p_name") != "BookClub" or data.get("p_members") != []:
                raise ValueError("Wrong group request")
            if "create-rejected" not in self.events:
                self.events.append("create-rejected")
                raise FixtureResponse("offline")
            self.events.append("create-retried")
            return GROUP
        if path == "/functions/v1/assistant":
            if "assistant-offline" not in self.events:
                self.events.append("assistant-offline")
                raise FixtureResponse("offline")
            self.events.append("assistant-retried")
            return {"intro": "Library picks", "picks": []}
        if path == "/functions/v1/search":
            term = data.get("query", "").strip().lower()
            self.events.append("search-" + term)
            if term == "offline":
                raise FixtureResponse("offline", 503)
            return {"results": movies if term == "compass" else [], "people": []}
        if path == "/functions/v1/discover":
            result = discover(data)
            if (
                data.get("genres")
                and data.get("yearFrom") == 2020
                and data.get("minRating") == 8
            ):
                self.events.append("discover-" + str(len(result["results"])))
            return result
        if path in (
            "/rest/v1/rpc/my_stats",
            "/rest/v1/rpc/my_year_summary",
            "/functions/v1/person",
            "/functions/v1/media-detail",
        ):
            raise FixtureResponse("No data", 404)
        if (
            path == "/rest/v1/profiles"
            and method == "GET"
            and query
            and ("username" in query or "or" in query)
        ):
            return [OTHER] if "deniz" in str(query) else []
        if method == "GET" and path in ("/rest/v1/profiles", "/rest/v1/age_checks"):
            return (
                [dict(PROFILE, hidden_types=self.hidden)]
                if path.endswith("/profiles")
                else [{"band": "13+"}]
            )
        if path == "/functions/v1/suggestions":
            return {"results": []}
        if path == "/rest/v1/rpc/my_groups":
            return [
                {
                    "id": GROUP,
                    "name": "Film Club",
                    "role": "member",
                    "member_count": 2,
                    "unread": 0,
                    "updated_at": NOW,
                }
            ]
        if path == "/rest/v1/chat_group_members" and method == "GET":
            return [
                {"role": "member", "profile": PROFILE},
                {"role": "owner", "profile": OTHER},
            ]
        if path == "/rest/v1/chat_group_messages":
            if method == "GET":
                return ([self.sent] if self.sent else []) + [
                    {
                        "id": uid(8),
                        "sender_id": PEER,
                        "body": "Testbench Poll",
                        "has_spoiler": False,
                        "created_at": NOW,
                        "post_type": "poll",
                        "post_id": POLL,
                    }
                ]
            if (
                method != "POST"
                or data.get("group_id") != GROUP
                or data.get("body") != "HelloDeniz"
            ):
                raise ValueError("Wrong group or message")
            self.record("send")
            self.sent = dict(data, id=MESSAGE, sender_id=ME, created_at=NOW)
            return self.sent
        if path == "/rest/v1/rpc/poll_cards":
            return [self.card()] if POLL in data["p_polls"] else []
        if path == "/rest/v1/rpc/vote_poll":
            if data.get("p_poll") != POLL or "p_media" not in data:
                raise ValueError("Wrong poll")
            choice = data["p_media"]
            self.record({FIRST: "vote", SECOND: "change", None: "withdraw"}[choice])
            self.mine = choice
            return None
        if path == "/rest/v1/rpc/react_message":
            if (
                not self.sent
                or data.get("p_id") != MESSAGE
                or data.get("p_kind") != "group"
            ):
                raise ValueError("Wrong reaction target")
            emoji = data["p_emoji"]
            self.record({"👍": "react", "🔥": "replace"}[emoji])
            self.reaction = emoji
            return uid(9)
        if path == "/rest/v1/rpc/delete_message":
            if data != {"p_id": MESSAGE, "p_group": True} or not self.sent:
                raise ValueError("Wrong delete target")
            self.record("delete")
            self.sent = self.reaction = None
            return None
        return []


class Handler(BaseHTTPRequestHandler):
    def handle_api(self):
        path = urlsplit(self.path).path
        try:
            data = json.loads(
                self.rfile.read(int(self.headers.get("Content-Length", 0))) or b"{}"
            )
            result = self.server.story.call(
                self.command,
                path,
                data,
                self.headers.get("Authorization"),
                parse_qs(urlsplit(self.path).query),
            )
            code = 200
        except FixtureResponse as exc:
            result, code = {"message": str(exc)}, exc.status
            if path == "/functions/v1/community":
                result["error"] = str(exc)
        except (ValueError, KeyError, TypeError) as exc:
            self.server.story.failed = True
            result, code = {"message": str(exc)}, 400
        body = json.dumps(result).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    do_HEAD = do_GET = do_POST = do_PATCH = do_DELETE = handle_api


if __name__ == "__main__":
    ThreadingHTTPServer.request_queue_size = 128
    server = ThreadingHTTPServer(("127.0.0.1", 54321), Handler)
    server.story = Story()
    server.serve_forever()
