"""Compile independent Maestro cases. Every Expo screen must have a named check."""

import json
from pathlib import Path
import re

uid = "00000000-0000-4000-8000-000000000003"
peer = uid[:-1] + "2"
missing = uid[:-2] + "33"
cases = {}


def selector(s):
    return {"id": s[1:]} if s.startswith("#") else {"text": s}


def commands(steps):
    for step in steps:
        if isinstance(step, dict):
            yield step
        elif step in ("stopApp", "waitForAnimationToEnd"):
            yield step
        elif step == "enter":
            yield {"pressKey": "Enter"}
        elif step == "hide":
            yield "hideKeyboard"
        elif step.startswith("="):
            yield {"inputText": step[1:]}
        elif step.startswith("@"):
            yield {"openLink": "momenta://" + step[1:]}
            yield "waitForAnimationToEnd"
            # Simulator confirmation can outlive the flow and block the next launch.
            yield {
                "runFlow": {
                    "when": {"platform": "iOS", "visible": "Open in .*Momenta.*"},
                    "commands": [{"tapOn": "Open"}, "waitForAnimationToEnd"],
                }
            }
        else:
            op, _, target = step.partition(":")
            if not target:
                op, target = "see", step
            sel = selector(target)
            if op in ("scroll", "choose"):
                yield {
                    "scrollUntilVisible": {
                        "element": sel,
                        "timeout": 12000,
                        "visibilityPercentage": 50,
                    }
                }
            yield {
                dict(
                    tap="tapOn",
                    choose="tapOn",
                    see="assertVisible",
                    scroll="assertVisible",
                    absent="assertNotVisible",
                )[op]: sel
            }


def signup_password(value):
    # New-password AutoFill can interrupt the first iOS keystroke when the rule
    # list appears. Enter individual characters and verify the live rules.
    return [
        {"runFlow": {"when": {"platform": "Android"}, "commands": [{"inputText": value}]}},
        {"runFlow": {"when": {"platform": "iOS"},
                     "commands": [{"inputText": ch} for ch in value] +
                                 [{"scrollUntilVisible": {"element": {"text": ".*✓ At least 8 characters.*"}, "timeout": 12000}}]}},
    ]


def case(route, *steps, path=None, name=None, kind=None, guest=False):
    key = name or route.split("/")[0] or "home"
    assert key not in cases
    link = path or route.replace("[id]", missing).replace("[username]", "deniz")
    init = (
        [
            {
                "launchApp": {
                    "clearState": True,
                    "clearKeychain": True,
                    "permissions": {"all": "deny"},
                }
            },
            "#auth-email",
        ]
        if guest
        else ["@" + link]
    )
    if route == "search" or key in {
        "admin",
        "badges",
        "bug-retry",
        "community",
        "delete-account",
        "discover",
        "episode",
        "invite-expired",
        "kvkk",
        "library",
        "list-offline",
        "membership",
        "muted",
        "privacy",
        "profile-edit",
        "settings-password",
        "shared-creation",
        "supporter-theme",
        "upcoming",
        "feedback-draft",
        "settings",
        "taste",
        "invite-valid",
        "invite-limit",
        "content-types",
        "content-toggle",
        "notifications-retry",
        "privacy-retry",
        "list-visibility",
        "assistant",
    }:
        init.insert(0, "stopApp")
    cases[key] = dict(
        route=route,
        kind=kind or ("interaction" if len(steps) > 1 else "screen"),
        suite="guest" if guest else "member",
        commands=list(commands(init + list(steps))),
    )


case(
    "sign-in",
    "choose:Forgot password",
    "tap:Send code",
    ".*Enter your account.s email address.*",
    "choose:Back to sign in",
    "#auth-submit",
    guest=True,
    name="recovery",
)
case(
    "sign-in",
    "choose:.*have an account.*Sign up",
    "choose:.*Already have an account.*Sign in",
    "choose:Forgot password",
    "Send code",
    guest=True,
    name="register",
)
case("terms", ".*Terms of Use.*")
case("kvkk", ".*KVKK Privacy Notice.*")
case("privacy", ".*Privacy Policy.*")
case("delete-account", ".*Account Deletion.*")
case("legal", ".*Terms of Use.*", path="legal?doc=terms")
case("auth-callback", "@auth-callback", ".*confirmation link is missing.*", guest=True)
case(
    "join/[code]",
    ".*(invite link has expired|load the invite).*",
    path="join/INVALID123",
)
case("s/[kind]/[id]", ".*list couldn.t be found.*", path="s/list/" + missing)


def account(role):
    return {
        "runFlow": {
            "file": "../login.yaml",
            "env": {"EMAIL": role + "@example.invalid"},
        }
    }


case(
    "onboarding",
    account("newprofile"),
    "Create your profile",
    "tap:username",
    "=ab",
    ".*3-24 characters.*",
    {"eraseText": 2},
    "=already_taken",
    ".*username is taken.*",
    {"eraseText": 13},
    "=reserved_name",
    ".*username isn.t available.*",
    {"eraseText": 13},
    "=freshreader",
    ".*Available.*",
    guest=True,
)
case("age-check", account("unknownage"), "Confirm your age", guest=True, kind="access")
case(
    "age-check",
    account("underage"),
    ".*can.t use Momenta.*",
    "@library",
    ".*can.t use Momenta.*",
    "absent:.*Bulk add.*",
    guest=True,
    name="age-blocked",
    kind="access",
)
case("", ".*(Hello|Tap 5 things).*", path="/")
case(
    "feed",
    "tap:Following",
    ".*Your feed is empty.*",
    "tap:For you",
    ".*Nothing for you yet.*",
    "tap:Find friends",
    "tap:.*Find your friends.*",
    "=unknown",
    ".*No user found.*",
)
case("inbox", "tap:Groups", ".*Film Club.*", "tap:People", ".*New message.*")
case(
    "group/[id]",
    ".*Testbench Poll.*",
    "#group-input",
    path="group/" + uid,
    kind="screen",
)
case("group-info", ".*Deniz.*", path="group-info?id=" + uid)
case(
    "group-new",
    ".*Who should join.*",
    "choose:Create group",
    ".*Give the group a name.*",
)
case(
    "group-new",
    "tap:.*Book club.*",
    "=BookClub",
    "hide",
    "choose:Create group",
    ".*create the group.*",
    "choose:Create group",
    "#group-input",
    name="group-retry",
)
case("list-edit", "choose:Create list", ".*Give your list a name.*")
case("list/[id]", ".*list couldn.t be found.*")
case("post/[id]", ".*post no longer exists.*")
case("post-new", ".*Start a poll.*")
case(
    "activity",
    ".*activity no longer exists.*",
    path="activity?user=" + peer + "&media=" + missing,
)
case(
    "episode",
    ".*episode couldn.t be found.*",
    path="episode?media=" + missing + "&season=1&episode=1",
)
case("recommendation/[id]", ".*chat couldn.t be found.*")
case("voice", ".*Nobody.s in the room.*", path="voice?kind=group&id=" + uid)
case(
    "assistant",
    "choose:.*I have 2 hours.*",
    "scroll:.*assistant can.t answer.*",
    "stopApp",
    "@assistant",
    "choose:.*I have 2 hours.*",
    "Library picks",
)
case("badges", ".*start fresh every year.*")
case("appeals", ".*automatic moderation.*")
case(
    "calendar",
    "Today",
    "tap:Next",
    "tap:Previous",
    "tap:Previous",
    "tap:Today",
    ".*Today.*",
)
case("community", ".*Nothing here yet.*")
case("content-types", ".*Content I.m into.*")
case("creation-new", ".*Name of your creation.*")
case("creation/[id]", ".*post has been removed.*")
case("creator", ".*Last 7 days.*")
case("data-sources", ".*Information and images.*")
case(
    "feedback",
    "tap:(?:.*, )?Bug",
    "choose:Send",
    ".*more detail.*",
    "tap:(?:.*, )?Other",
    ".*Write what.*",
)
case(
    "find-friends",
    "tap:.*Find your friends.*",
    "=unknown",
    "hide",
    ".*No one found.*",
    "tap:unknown",
    {"eraseText": 7},
    "=deniz",
    "enter",
    "#find-friends-results",
    ".*Deniz.*",
)
case("follow-requests", ".*No pending follow requests.*")
case(
    "follows",
    ".*have any followers yet.*",
    "tap:.*Following.*",
    ".*not following anyone yet.*",
    "tap:.*Followers.*",
    ".*have any followers yet.*",
)
case("genres", ".*Only you can see your picks.*")
case("gifs", ".*GIFs aren.t available.*")
case("guide", ".*Tap a topic.*")
for route in ["library", "steam-linked", "xbox-linked"]:
    case(route, ".*Bulk add.*")
case("media/[id]", ".*load this title.*")
case("membership", ".*free for everyone.*")
case("meme-list", ".*No moments yet.*")
case("meme-new", ".*Pick an image.*")
case("meme/[id]", ".*post has been removed.*")
case(
    "music-import",
    ".*get your Spotify data.*",
    "tap:YouTube Music",
    ".*get your YouTube Music data.*",
    "tap:Spotify",
    ".*get your Spotify data.*",
)
case(
    "video-import",
    "tap:IMDb",
    "scroll:.*My IMDb ratings.*",
    {"scrollUntilVisible": {"direction": "UP", "element": {"text": "Letterboxd"}}},
    "tap:Letterboxd",
    "scroll:.*Letterboxd data page.*",
    "absent:.*My IMDb ratings.*",
)
case("muted", ".*muted anyone.*")
case("new-password", "choose:Save", ".*must be at least 8 characters.*")
case("not-suggested", ".*Nothing here.*")
case(
    "notification-settings",
    ".*reach your phone.*",
    ".*Messages and recommendations.*",
    kind="screen",
)
case("notifications", ".*No notifications yet.*")
case("person/[id]", ".*load this person.*")
case(
    "privacy-settings",
    ".*Private account.*",
    "choose:.*Only my followers.*",
    "choose:.*Everyone.*",
)
case("profile", ".*@reader.*")
case("profile-edit", ".*Your username.*reader.*")
case("reels", ".*load right now.*")
case("settings", "scroll:.*Change password.*", kind="screen")
case("stats", ".*load your stats.*")
case("supporter-theme", ".*opens your profile.*")
case("taste", ".*Welcome.*")
case("upcoming", ".*Add what you.*")
case(
    "user-library",
    ".*Nothing here.*",
    path="user-library?userId=" + peer + "&name=Deniz&section=done&type=movie",
)
case("user/[username]", ".*@deniz.*")
case("year-summary", ".*load your summary.*")
case("admin-security", "Two-step sign-in")
for suffix in ("", "-ads", "-appeals", "-feedback", "-members", "-team", "-usage"):
    case("admin" + suffix, ".*6-digit code from your authenticator.*", kind="access")
case(
    "search",
    "tap:Search movies.*",
    "=Compass",
    "enter",
    "tap:(?:.*, )?Filter",
    "Genre",
    "waitForAnimationToEnd",
    {"tapOn": {"id": "filter-chip-Drama", "retryTapIfNoChange": False}},
    ".*Show 4 results.*",
    "choose:2020 and later",
    ".*Show 3 results.*",
    "choose:8[+] .*",
    "tap:Show 1 result",
    ".*North.*",
    "absent:.*East.*",
    "tap:(?:.*, )?Filter .*3",
    "Genre",
    "waitForAnimationToEnd",
    {"tapOn": {"id": "filter-chip-Comedy", "retryTapIfNoChange": False}},
    "tap:Show 2 results",
    ".*East.*",
)
case(
    "search",
    "tap:Search movies.*",
    "=NoTitle",
    "enter",
    ".*No results found.*",
    "choose:.*Let us know.*",
    ".*Missing title.*NoTitle.*",
    name="missing-title",
)
case(
    "discover",
    # Result rows also contain the genre. Only the chip precedes the year filter.
    "scroll:Genre",
    "scroll:Release year",
    {"tapOn": {"text": "Drama", "above": {"text": "Release year"}}},
    "choose:2020 and later",
    "choose:8[+] .*",
    "scroll:.*North.*",
    "absent:.*East.*",
)
case(
    "bulk-add",
    "tap:Search for what.*",
    "=Compass",
    "enter",
    "tap:.*North.*",
    ".*1 selected.*",
    "tap:.*East.*",
    ".*2 selected.*",
    "tap:Continue .*",
    ".*For 2 items.*",
    "choose:Want to watch",
    "choose:Add 2 items",
    ".*save, try again.*",
    ".*For 2 items.*",
)

case(
    "sign-in",
    "choose:Forgot password",
    "tap:Email",
    "=reader@example.invalid",
    "enter",
    "choose:Save password",
    ".*Enter the full code.*",
    "choose:Back to sign in",
    "#auth-submit",
    guest=True,
    name="reset-code",
)
case(
    "sign-in",
    "choose:.*have an account.*Sign up",
    {"scrollUntilVisible": {"direction": "UP", "element": {"id": "auth-email"}}},
    "tap:#auth-email",
    "=reader@example.invalid",
    "hide",
    "tap:#auth-password",
    *signup_password("abc12345"),
    "hide",
    "choose:#terms-checkbox",
    "choose:#auth-submit",
    ".*password is too common.*",
    guest=True,
    name="weak-password",
)
case(
    "sign-in",
    "choose:.*have an account.*Sign up",
    {"scrollUntilVisible": {"direction": "UP", "element": {"id": "auth-email"}}},
    "tap:#auth-email",
    "=reader@example.invalid",
    "hide",
    "tap:#auth-password",
    *signup_password("Reader2026Sample"),
    "hide",
    "choose:#terms-checkbox",
    "choose:#auth-submit",
    "tap:Verification code",
    "=12",
    "hide",
    "choose:Verify",
    ".*full verification code.*",
    "tap:12",
    "=345678",
    {
        "runFlow": {
            "when": {"true": "${USE_BACK == 'true'}"},
            "commands": ["hideKeyboard"],
        }
    },
    "choose:Verify",
    ".*code is invalid.*",
    "choose:Resend code",
    ".*new code was requested.*",
    guest=True,
    name="email-verification",
)
for doc, title in [
    ("privacy", "Privacy Policy"),
    ("kvkk", "KVKK Privacy Notice"),
    ("delete", "Account Deletion"),
    ("bad", "Privacy Policy"),
]:
    case("legal", ".*" + title + ".*", path="legal?doc=" + doc, name="doc-" + doc)
for code, expected in [
    ("full", ".*group is full.*"),
    ("broken", ".*join the group.*"),
    ("limit", ".*too many groups.*"),
    ("expired", ".*invite link has expired.*"),
    ("valid", "#group-input"),
]:
    case(
        "join/[code]",
        ".*invited to Film Club.*",
        "tap:Join group",
        expected,
        path="join/" + code,
        name="invite-" + code,
    )
case(
    "join/[code]",
    ".*load the invite.*",
    "tap:Try again",
    ".*load the invite.*",
    path="join/offline",
    name="invite-offline",
)
case(
    "s/[kind]/[id]",
    ".*invited to Film Club.*",
    "tap:Join group",
    "#group-input",
    path="s/group/valid",
    name="shared-invite",
)
for kind, expected in [
    ("user", ".*@deniz.*"),
    ("creation", ".*post has been removed.*"),
    ("meme", ".*post has been removed.*"),
]:
    case(
        "s/[kind]/[id]",
        expected,
        path="s/" + kind + "/" + ("deniz" if kind == "user" else missing),
        name="shared-" + kind,
    )
case("library", "choose:.*Bulk add.*", ".*Search for what.*", name="library-add")
case("profile-edit", "choose:Save", ".*save, please try again.*", name="edit-offline")
case(
    "feedback",
    "tap:(?:.*, )?Bug",
    "tap:.*What were you doing.*",
    "=DisplayProblem",
    "hide",
    "choose:Send",
    ".*send, please try again.*",
    ".*DisplayProblem.*",
    "choose:Send",
    ".*Thank you.*",
    "tap:OK",
    "scroll:.*DisplayProblem.*",
    name="bug-retry",
)
case(
    "post-new",
    "tap:.*What.s on your mind.*",
    "=ReadingGroup",
    {"runFlow":{"when":{"platform":"Android"},"commands":["hideKeyboard"]}},
    # An iOS keyboard dismissal by tapping the page can launch the poll composer.
    {"scrollUntilVisible":{"element":{"text":"Post","below":{"text":".*Only my followers.*"}},"timeout":18000}},
    {"tapOn":{"text":"Post","below":{"text":".*Only my followers.*"}}},
    ".*Post rejected by fixture.*",
    ".*ReadingGroup.*",
    name="post-retry",
)
case(
    "list-edit",
    "tap:.*summer playlist.*",
    "=Weekend",
    {"runFlow":{"when":{"platform":"Android"},"commands":["hideKeyboard"]}},
    "choose:Create list",
    ".*save, try again.*",
    ".*Weekend.*",
    name="list-offline",
)
case(
    "list-edit",
    ".*Road trip songs.*",
    ".*Public.*",
    path="list-edit?music=1",
    name="playlist",
    kind="screen",
)
case(
    "search",
    "tap:Search movies.*",
    "=Compass",
    "enter",
    "tap:(?:.*, )?Filter",
    "Genre",
    "waitForAnimationToEnd",
    {"tapOn": {"id": "filter-chip-Drama", "retryTapIfNoChange": False}},
    "choose:2010s",
    "choose:8[+] .*",
    "tap:Show 1 result",
    ".*South.*",
    "absent:.*North.*",
    "tap:(?:.*, )?Filter .*3",
    "Genre",
    "waitForAnimationToEnd",
    "tap:Clear",
    "tap:Show 5 results",
    ".*North.*",
    name="filters-clear",
)
case(
    "search",
    "tap:Search movies.*",
    "=Compass",
    "enter",
    "tap:(?:.*, )?Filter",
    "Genre",
    "waitForAnimationToEnd",
    {"tapOn": {"id": "filter-chip-Comedy", "retryTapIfNoChange": False}},
    "choose:2010s",
    "tap:Show 0 results",
    ".*No results with these filters.*",
    "absent:.*East.*",
    name="filters-empty",
)
case(
    "search",
    "tap:Search movies.*",
    "=Offline",
    "enter",
    ".*Search failed.*",
    name="search-offline",
)
case(
    "settings",
    "choose:.*Change password.*",
    ".*New password.*",
    name="settings-password",
)
case("settings", "choose:Privacy|.*Privacy, Private account, follow requests, comments.*", ".*Private account.*", name="settings-privacy")
case(
    "library",
    "tap:#library-sort",
    ".*Sort.*Added.*",
    "tap:#library-sort",
    ".*Sort.*Updated.*",
    name="library-sort",
)

for link in ["library", "profile", "settings", "group/" + uid, "media/" + missing]:
    case(
        "sign-in",
        "@" + link,
        "#auth-email",
        "#auth-password",
        "absent:#feed-bottom",
        name="signed-out-" + link.split("/")[0],
        guest=True,
        kind="access",
    )

    case(
        "sign-in",
        "stopApp",
        "@" + link,
        "#auth-email",
        "#auth-password",
        "absent:#feed-bottom",
        name="cold-link-" + link.split("/")[0],
        guest=True,
        kind="access",
    )


def switch(label):
    target = {
        "Messages and recommendations": "push-messages",
        "Private account": "account-private",
        "Movie": "type-movie",
        "Public": "list-public",
    }[label]
    return {"tapOn": {"id": target, "retryTapIfNoChange": False}}


case(
    "notification-settings",
    "Messages and recommendations",
    switch("Messages and recommendations"),
    ".*save, try again.*",
    switch("Messages and recommendations"),
    "absent:.*save, try again.*",
    switch("Messages and recommendations"),
    name="notifications-retry",
)
case(
    "privacy-settings",
    "Private account",
    switch("Private account"),
    ".*save.*",
    switch("Private account"),
    "absent:.*Couldn.t save.*",
    switch("Private account"),
    name="privacy-retry",
)
case("content-types", "Movie", switch("Movie"), switch("Movie"), name="content-toggle")
case(
    "taste",
    "tap:.*Search for a favorite.*",
    "Search for a favorite",
    name="taste-search",
)
case(
    "feedback",
    "tap:(?:.*, )?Other",
    "tap:.*Write what.*",
    "=IdeaForReader",
    "hide",
    "tap:(?:.*, )?Bug",
    ".*IdeaForReader.*",
    "tap:(?:.*, )?Suggestion",
    ".*IdeaForReader.*",
    name="feedback-draft",
)
case(
    "list-edit",
    "scroll:Public",
    switch("Public"),
    ".*Only you can see it.*",
    switch("Public"),
    ".*Shows on your profile.*",
    name="list-visibility",
)


def build(dest):
    routes = {
        re.sub(
            r"\([^/]+\)/|^index$",
            "",
            str(p.relative_to("apps/mobile/src/app").with_suffix("")),
        ).removesuffix("index")
        for p in Path("apps/mobile/src/app").rglob("*.tsx")
        if p.stem != "_layout"
    }
    diff = routes.symmetric_difference(c["route"] for c in cases.values())
    if diff:
        raise ValueError("Unmapped routes " + str(diff))
    dest.mkdir(parents=True, exist_ok=True)
    source = Path(".maestro/mobile.yaml").read_text()
    # Use the same Save Password dismissal on iPad as the main member journey.
    prefix = source[source.index("- scrollUntilVisible:"):source.index(
        '- extendedWaitUntil:\n    visible: "Skip for now'
    )]
    (dest / "login.yaml").write_text(
        "appId: app.momenta.mobile\n---\n"
        + prefix.replace("reader@example.invalid", "${EMAIL}").replace("Demo12345", "reader27184")
    )
    for name, c in cases.items():
        folder = dest / c["suite"]
        folder.mkdir(exist_ok=True, parents=True)
        lines = ["appId: app.momenta.mobile", "name: " + name, "---"]
        for cmd in c["commands"]:
            if isinstance(cmd, str):
                lines.append("- " + cmd)
            else:
                key, value = next(iter(cmd.items()))
                lines.append("- " + key + ": " + json.dumps(value, ensure_ascii=False))
        (folder / (name + ".yaml")).write_text("\n".join(lines) + "\n")
    (dest / "catalog.json").write_text(json.dumps(cases, indent=2, ensure_ascii=False))
    print(len(routes), "routes,", len(cases), "Maestro cases")


if __name__ == "__main__":
    build(Path("evidence/flows"))
