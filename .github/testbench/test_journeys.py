import contextlib
import io
import json
import re
import tempfile
import unittest
from pathlib import Path

from journeys import build, cases
from mobile_api import EMAIL, FixtureResponse, Story, TOKEN, discover
from verify_journeys import required, verify


class Journeys(unittest.TestCase):
    def test_filters(self):
        for genres, year, rating, titles in [
            (["Drama"], None, 0, ["North", "South", "West", "Center"]),
            (["Drama"], 2020, 8, ["North"]),
            (["Drama", "Comedy"], 2020, 8, ["North", "East"]),
        ]:
            result = discover(dict(genres=genres, yearFrom=year, minRating=rating))
            self.assertEqual([item["title"] for item in result["results"]], titles)

    def test_ios_confirmation_after_each_deep_link(self):
        links = 0
        for case in cases.values():
            steps = case["commands"]
            for i, cmd in enumerate(steps):
                if "openLink" not in cmd:
                    continue
                links += 1
                self.assertEqual(steps[i + 1], "waitForAnimationToEnd")
                dialog = steps[i + 2]["runFlow"]
                self.assertEqual(dialog["when"]["platform"], "iOS")
                self.assertRegex("Open in “Momenta”?", dialog["when"]["visible"])
                self.assertEqual(dialog["commands"][0], {"tapOn": "Open"})
        self.assertGreater(links, 80)

    def test_discover_genre_is_not_a_result_row(self):
        taps = [c["tapOn"] for c in cases["discover"]["commands"] if "tapOn" in c]
        self.assertEqual(taps[0]["text"], "Drama")
        self.assertEqual(taps[0]["above"]["text"], "Release year")

    def test_age_credentials(self):
        for role in ("newprofile", "underage", "unknownage"):
            story = Story()
            body = {"email": role + "@example.invalid", "password": "reader27184"}
            result = story.call("POST", "/auth/v1/token", body, None)
            self.assertEqual(result["access_token"], role)
            self.assertEqual(story.events, ["login-" + role])
            with self.assertRaises(ValueError):
                story.call("POST", "/auth/v1/token", dict(body, password="wrong"), None)

    def test_catalog(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            build(out)
            self.assertTrue(required.keys() <= cases.keys())
            self.assertEqual(len(list(out.glob("*/*.yaml"))), len(cases))
            for c in cases.values():
                self.assertTrue(any("assertVisible" in step for step in c["commands"]))
                for cmd in c["commands"]:
                    if isinstance(cmd, dict):
                        for selector in cmd.values():
                            if isinstance(selector, dict) and "text" in selector:
                                re.compile(selector["text"])

    def test_not_green_on_missing_reports_or_evidence(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(
            io.StringIO()
        ):
            out = Path(tmp)
            (out / "flows").mkdir()
            (out / "flows/catalog.json").write_text(
                json.dumps({"assistant": cases["assistant"]})
            )
            (out / "events.json").write_text("[]")
            self.assertFalse(verify(out))
            for suite, name in [
                ("member", "assistant"),
                ("results", "Momenta native group journey"),
            ]:
                (out / (suite + ".xml")).write_text(
                    f'<testsuite><testcase name="{name}" status="SUCCESS"/></testsuite>'
                )
            self.assertFalse(verify(out))
            (out / "events.json").write_text(json.dumps(required["assistant"]))
            self.assertTrue(verify(out))

    def test_invites(self):
        story = Story()
        story.call(
            "POST", "/auth/v1/token", dict(email=EMAIL, password="Demo12345"), None
        )

        def join(code):
            return story.call(
                "POST",
                "/rest/v1/rpc/join_chat_group",
                dict(p_code=code),
                "Bearer " + TOKEN,
            )

        with self.assertRaisesRegex(FixtureResponse, "group_full"):
            join("full")
        self.assertTrue(join("valid"))
        self.assertFalse(story.failed)
