"""The voter button and pre-vote hint share words in English."""

import re
import unittest
from pathlib import Path


class PollSelector(unittest.TestCase):
    def test_button_with_or_without_chevron_excludes_hint(self):
        root = Path(__file__).resolve().parents[2]
        flow = (root / ".maestro/poll.yaml").read_text()
        patterns = re.findall(
            r'^- (?:assertNotVisible|tapOn): "([^"]*Who voted for what[^"]*)"', flow, re.M
        )
        self.assertEqual(len(patterns), 4)
        for locale in ("en", "tr"):
            source = (root / f"apps/mobile/src/locales/{locale}/social.ts").read_text()
            labels = dict(re.findall(r'(whoVoted|namesVisible|tapToVote): "([^"]+)"', source))
            hint = labels["tapToVote"] + " " + labels["namesVisible"]
            for pattern in patterns:
                matcher = re.compile(pattern, re.I)
                self.assertIsNone(matcher.fullmatch(hint))
                self.assertIsNone(matcher.fullmatch(labels["namesVisible"]))
                for icon in ("", " \uf123"):
                    self.assertIsNotNone(matcher.fullmatch(labels["whoVoted"] + icon))
