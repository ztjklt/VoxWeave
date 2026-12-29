"""Run with .venv/bin/python -B -m unittest tests.test_voice_activity."""
import unittest
import numpy as np
from server.local_asr import active_voice_blocks


class DistantSpeechTests(unittest.TestCase):
    @staticmethod
    def signal(levels):
        index = np.arange(len(levels) * 1600, dtype=np.float32)
        return np.repeat(np.float32(levels), 1600) * np.sin(index * .08) * np.sqrt(2.) / 32768.

    def test_full_far_field_phrase_can_be_enrolled(self):
        self.assertGreaterEqual(active_voice_blocks(self.signal([95, 170, 205, 100] * 8)), 12)

    def test_long_quiet_room_or_padded_reply_stays_unassigned(self):
        for levels in ([210] * 40, [3, 56, 42, 0] * 10, [0]*10 + [420]*5 + [0]*15):
            self.assertLess(active_voice_blocks(self.signal(levels)), 6)

    def test_quiet_tail_cannot_turn_short_interjection_into_enrollment(self):
        for levels in ([90]*11 + [170]*5, [110, 118, 80]*6 + [1200]*5):
            self.assertLess(active_voice_blocks(self.signal(levels)), 6)


if __name__ == '__main__':
    unittest.main()
