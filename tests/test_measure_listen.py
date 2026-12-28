import runpy
import unittest
from pathlib import Path


measure = runpy.run_path(str(Path(__file__).resolve().parents[1] / "scripts/lecture-replay/measure-listen.py"))


def match(ref, turns, rows, captions):
    samples = [{"time": ms / 1000, "audience": {"caption": text}} for ms, text in captions]
    results = measure["match_side"](samples, "audience", ref, turns, rows, str, False, 0)
    return measure["summarize_side"](rows, "audience", *results)


class VisibleDelay(unittest.TestCase):
    def test_expired_turn_still_disambiguates_a_repeated_ending(self):
        ref = list("首先准备原地保留") + [None] + list("随后准备原地保留") + [None]
        turns = [(800, 1800, 0, 9), (22100, 23200, 9, 18)]
        rows = [dict(startMs=1500, endMs=1800, span=(6, 8), observationComplete=True),
                dict(startMs=22700, endMs=23200, span=(15, 17), observationComplete=True)]
        captions = [(2000, "准备原地保留"), (2100, ""), (22400, "准备原地保留")]
        self.assertEqual(match(ref, turns, rows, captions)["unmatchedReasons"], {"ambiguousContext": 2})
        result = match(ref, turns, rows, captions + [(23500, "随后准备原地保留")])
        self.assertEqual((result["paired"], result["negative"], result["medianMs"]), (1, 0, 300))
        self.assertIsNone(rows[0]["audience"]["firstMs"])
        self.assertEqual(rows[1]["audience"]["firstMs"], 23500)

    def test_negative_first_observation_stays_reviewable_after_a_subtitle_update(self):
        row = dict(startMs=2000, endMs=3200, span=(4, 6), observationComplete=True)
        summary = match(list("观察一片林地") + [None], [(0, 3200, 0, 7)], [row],
                        [(1600, "观察一片林地"), (3600, "观察一片林地了")])
        self.assertEqual(row["audience"]["earlyCandidate"]["delayMs"], -1600)
        self.assertIsNone(row["audience"]["delayMs"])
        self.assertEqual((summary["paired"], summary["negative"], summary["within1s"]), (0, 1, 0))
        self.assertIsNone(summary["p95Ms"])

    def test_last_sample_is_inclusive_and_incomplete_unmatched_windows_are_separate(self):
        row = dict(startMs=3000, endMs=4000, span=(0, 3))
        complete = measure["complete_window"]
        self.assertTrue(complete(row, 0, 0, 24000))
        self.assertFalse(complete(row, 0, 0, 23999))
        self.assertFalse(complete(row, 0, 2601, 24000))
        rows = [dict(row, observationComplete=True), dict(row, observationComplete=False),
                dict(row, observationComplete=False)]
        summary = measure["summarize_side"](rows, "audience", {2: dict(firstMs=4000, delayMs=0)}, {}, {})
        self.assertEqual(summary["unmatchedReasons"], {"unmatched": 1, "insufficientObservation": 1})
        self.assertEqual((summary["eligible"], summary["unmatchedIncompleteWindow"]), (3, 1))
        self.assertEqual((summary["paired"], summary["within1s"], summary["medianMs"]), (1, 1, 0))
