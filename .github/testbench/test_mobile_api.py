import unittest

from mobile_api import EMAIL, FIRST, GROUP, MESSAGE, POLL, SECOND, STEPS, TOKEN, Story


class MobileJourney(unittest.TestCase):
    def setUp(self):
        self.story = Story()
        self.story.call(
            "POST", "/auth/v1/token", {"email": EMAIL, "password": "Demo12345"}, None
        )

    def post(self, path, **payload):
        return self.story.call("POST", "/rest/v1/" + path, payload, "Bearer " + TOKEN)

    def test_incomplete_flow_cannot_pass(self):
        with self.assertRaises(ValueError):
            self.story.call("GET", "/verified", {}, None)
        with self.assertRaises(ValueError):
            self.post("rpc/vote_poll", p_poll=POLL, p_media=SECOND)
        with self.assertRaises(ValueError):
            self.post("rpc/vote_poll", p_poll=GROUP, p_media=FIRST)

    def test_peer_vote_and_message_lifecycle(self):
        def votes():
            return [o["votes"] for o in self.story.card()["options"]]

        self.assertEqual(votes(), [None, None])
        for key, distribution in [
            (FIRST, [1, 1]),
            (SECOND, [0, 2]),
            (None, [None, None]),
        ]:
            self.post("rpc/vote_poll", p_poll=POLL, p_media=key)
            self.assertEqual(votes(), distribution)
        self.post("chat_group_messages", group_id=GROUP, body="HelloDeniz")
        for emoji in ["👍", "🔥"]:
            self.post("rpc/react_message", p_kind="group", p_id=MESSAGE, p_emoji=emoji)
            self.assertEqual(self.story.reaction, emoji)
        self.post("rpc/delete_message", p_id=MESSAGE, p_group=True)
        self.assertEqual(self.story.call("GET", "/verified", {}, None), STEPS)

    def test_session_required_after_login(self):
        for path in ("/functions/v1/suggestions", "/rest/v1/rpc/my_groups"):
            with self.assertRaisesRegex(ValueError, "Missing fixture session"):
                self.story.call("POST", path, {}, None)
        self.assertEqual(
            self.story.call("POST", "/functions/v1/suggestions", {}, "Bearer " + TOKEN),
            {"results": []},
        )
