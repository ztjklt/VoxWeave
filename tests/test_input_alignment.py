import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts/lecture-replay"))
from input_alignment import inspect, match_window


class InputClockTest(unittest.TestCase):
    def test_distinguishes_a_missing_frame_from_delayed_delivery(self):
        source = np.random.default_rng(81).integers(5, 70, size=2100).astype(float)
        clock = [[0, 374000], [23000, 397000]]
        for drop, wait in [(0, 0), (0, 500), (300, 0)]:
            packets = [[i * 100 + 130 + wait, *s] for i, s in enumerate(source.reshape(-1, 10))
                       if not 82 <= i < 82 + drop // 100]
            result = inspect(source, packets, clock, 374000)
            self.assertEqual(result["netDriftMs"], drop)
            self.assertEqual(result["medianSocketLagMs"], wait + 30)
            self.assertGreater(result["matched"], 34)
            self.assertEqual(result["discontinuities"], int(bool(drop)))

    def test_equal_patterns_and_silence_cannot_establish_a_lag(self):
        repeated = np.tile(np.arange(100.), 12)
        self.assertIsNone(match_window(repeated, repeated[:100], 0, 1010))
        self.assertIsNone(match_window(repeated, np.zeros(100), 0, 1010))

    def test_backlog_is_measured_after_the_source_ends_if_the_clock_still_runs(self):
        source = np.random.default_rng(81).integers(5, 70, size=2000)
        packets = [[i * 100 + 130 + (6500 if i >= 50 else 0), *s]
                   for i, s in enumerate(source.reshape(-1, 10))]
        result = inspect(source, packets, [[0, 374000], [30000, 404000]], 374000)
        self.assertEqual(result["p95SocketLagMs"], 6530)
        self.assertEqual(result["packetsAfterSourceWithinClock"], 66)
        self.assertEqual(result["matched"], result["candidateWindows"])
        self.assertEqual(result["windows"][-1]["sourceMs"], 394000)
        self.assertEqual(result["coverage"]["unmatchedIntervals"], [])
        self.assertTrue(result["continuityCoverageComplete"])
        self.assertEqual(result["discontinuities"], 0)

    def test_unmatched_head_and_tail_are_not_evidence_of_zero_loss(self):
        source = np.random.default_rng(81).integers(5, 70, size=2000)
        packets = [[i * 100 + 130, *s] for i, s in enumerate(source.reshape(-1, 10)) if 3 <= i < 195]
        result = inspect(source, packets, [[0, 374000], [21000, 395000]], 374000)
        self.assertEqual(result["coverage"]["unmatchedIntervals"], [[374000, 374300], [393500, 394000]])
        self.assertEqual(result["coverage"]["coveredMs"], 19200)
        self.assertEqual(result["coverage"]["longestUnmatchedMs"], 500)
        self.assertEqual(result["matchedNetDriftMs"], 0)
        self.assertIsNone(result["netDriftMs"])
        self.assertIsNone(result["discontinuities"])

    def test_outside_clock_packets_cannot_be_clamped_to_the_nearest_anchor(self):
        source = np.random.default_rng(6).integers(5, 70, size=400)
        packets = [[i * 100 + 100, *s] for i, s in enumerate(source.reshape(-1, 10))]
        result = inspect(source, packets, [[500, 500], [3000, 3000]], 0)
        self.assertEqual((result["packetsBeforeClock"], result["packetsAfterClock"]), (4, 10))
        self.assertGreater(result["outsideClockWindows"], 0)
        self.assertEqual(result["tested"] + result["outsideClockWindows"], result["candidateWindows"])
        self.assertTrue(all(13 <= w["frame"] <= 29 for w in result["windows"]))
        self.assertIsNone(result["discontinuities"])

    def test_matching_endpoints_do_not_certify_continuity_through_silence(self):
        source = np.random.default_rng(9).integers(5, 70, size=800)
        source[200:600] = 0
        packets = [[i * 100 + 130, *s] for i, s in enumerate(source.reshape(-1, 10))]
        result = inspect(source, packets, [[0, 0], [9000, 9000]], 0)
        self.assertEqual(result["netDriftMs"], 0)
        self.assertEqual(result["coverage"]["unmatchedIntervals"], [[2000, 6000]])
        self.assertIsNone(result["discontinuities"])

    def test_silence_beyond_search_limit_and_no_packets_have_no_lag_estimate(self):
        source = np.random.default_rng(72).integers(5, 70, size=300)
        for packets, beyond in [
            ([], False),
            ([[i * 100 + 100, *([0] * 10)] for i in range(30)], False),
            ([[35000 + i * 100, *s] for i, s in enumerate(source.reshape(-1, 10))], True),
        ]:
            result = inspect(source, packets, [[0, 0], [40000, 40000]], 0)
            self.assertEqual(result["outsideSearchWindows"] > 0, beyond)
            self.assertEqual(result["coverage"]["unmatchedIntervals"], [[0, 3000]])
            self.assertEqual(result["matched"], 0)
            for key in ("medianSocketLagMs", "p95SocketLagMs", "netDriftMs", "discontinuities"):
                self.assertIsNone(result[key])
