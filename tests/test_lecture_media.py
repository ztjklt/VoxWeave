import runpy
import unittest
from pathlib import Path

import numpy as np

media = runpy.run_path(str(Path(__file__).resolve().parents[1] /
                            "scripts/lecture-replay/verify-media.py"))


class LectureMediaTest(unittest.TestCase):
    def test_window_boundaries_count(self):
        gaps = media["capture_gaps"]
        partial = gaps(np.array([19., 31.40, 31.45, 34.]), 19.5, 31.5)
        self.assertEqual(partial["maxMs"], 11900)
        self.assertEqual(partial["longestGapStart"], 19.5)
        self.assertEqual(partial["longestGapEnd"], 31.4)
        empty = gaps(np.array([17., 33.]), 19.5, 31.5)
        self.assertEqual(empty["frames"], 0)
        self.assertEqual(empty["maxMs"], 12000)
        tail = gaps(np.array([19.5, 21., 32.]), 19.5, 31.5)
        self.assertEqual(tail["maxMs"], 10500)

    def test_continuity_finds_local_mute(self):
        test = media["continuity"]
        src = np.random.default_rng(7).normal(0, .1, 8000*61 + 67).astype("<f4")
        self.assertEqual(test(src, src)["windows"], 611)
        self.assertLess(test(src, src * .99)["maxRelativeRms"], .02)
        for j in [0, 32190, 8_000 * 60 - 400, len(src) - 800]:
            audio = src.copy()
            audio[j:j+800] = 0
            with self.assertRaisesRegex(AssertionError, '音频局部缺失'):
                test(src, audio)
        fade = src.copy()
        fade[-320:] *= np.arange(320, 0, -1) / 320
        self.assertLess(test(src, fade, 320)["maxRelativeRms"], 1e-5)


if __name__ == "__main__":
    unittest.main()
