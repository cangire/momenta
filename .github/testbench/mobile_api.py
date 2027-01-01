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


class Story:
    def __init__(self):
        self.steps = []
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

    def call(self, method, path, data, auth):
        if path == "/auth/v1/health":
            return {}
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
            if data.get("email") != EMAIL or data.get("password") != "Demo12345":
                raise ValueError("Unexpected fixture credentials")
            self.record("login")
            return {
                "user": USER,
                "access_token": TOKEN,
                "refresh_token": "demo-refresh",
                "expires_in": 3600,
                "token_type": "bearer",
            }
        if path == "/auth/v1/user":
            return USER
        if auth != "Bearer " + TOKEN or not self.steps:
            if path in ("/functions/v1/suggestions", "/rest/v1/rpc/my_groups"):
                raise ValueError("Missing fixture session for " + path)
            return []
        if method == "GET" and path in ("/rest/v1/profiles", "/rest/v1/age_checks"):
            return [PROFILE] if path.endswith("/profiles") else [{"band": "13+"}]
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
                self.command, path, data, self.headers.get("Authorization")
            )
            code = 200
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
