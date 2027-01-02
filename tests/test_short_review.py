import unittest
from types import SimpleNamespace
from unittest.mock import Mock

from server.local_asr import recover_gap, short_review


class ShortReviewTest(unittest.TestCase):
    def setUp(self):
        self.engine = Mock()
        self.audio = bytes(16000)
        self.simplify = SimpleNamespace(convert=lambda text: text)

    def check(self, text, confidence=-.2, silence=.04, mps=False):
        self.engine.transcribe.return_value = ([SimpleNamespace(
            text=text, avg_logprob=confidence, no_speech_prob=silence)], None)
        return short_review(self.engine, self.audio, self.simplify, mps)

    def test_only_one_unprompted_read_of_the_full_span(self):
        for mps, value in [(False, '今天周二。'), (True, 'North entrance.'), (False, 'A.'), (True, '7%')]:
            self.engine.reset_mock()
            self.assertEqual(self.check(value, mps=mps), value)
            self.engine.transcribe.assert_called_once()
            args, opts = self.engine.transcribe.call_args
            self.assertIs(args[0], self.audio)
            self.assertNotIn('initial_prompt', opts)
            self.assertFalse(opts['condition_on_previous_text'])
            self.assertFalse(opts['without_timestamps'])
            self.assertEqual(opts['beam_size'], 2 if mps else 3)

    def test_no_change_to_the_authoritative_minimum_or_speaker_assignment(self):
        for n in [6400, 16000, 95999]:
            self.audio = bytes(n)
            self.assertEqual(self.check('沿右侧继续前进。'), '沿右侧继续前进。')
            self.engine.reset_mock()
            self.assertEqual(recover_gap(self.engine, self.audio, self.simplify, '',
                                         '前面就是入口所在的位置大家可以沿右侧继续前进。', False), ('', None))
            self.engine.transcribe.assert_not_called()
        for n in [0, 6399, 96000, 200000]:
            self.audio = bytes(n)
            self.assertEqual(self.check('不会出现。'), '')
            self.engine.transcribe.assert_not_called()

    def test_a_weak_or_corrupt_second_pass_does_not_manufacture_text(self):
        for confidence, silence in [(-1, .01), (-.2, .55), (float('nan'), .04), (-.1, float('nan'))]:
            self.assertEqual(self.check('候选文字', confidence, silence), '')
        for text in ['', '?!', '优优独播剧场。', '滑板' * 32, '到右侧。中文字幕志愿者：小新']:
            self.assertEqual(self.check(text), '')
        for failure in [RuntimeError(), ValueError()]:
            self.engine.transcribe.side_effect = failure
            self.assertEqual(self.check('不会出现。'), '')

    def test_reject_the_whole_result_if_a_single_part_is_unreliable(self):
        self.engine.transcribe.return_value = (iter([
            SimpleNamespace(text='先前', avg_logprob=-.4, no_speech_prob=.1),
            SimpleNamespace(text='不对', avg_logprob=-1.2, no_speech_prob=.3),
        ]), None)
        self.assertEqual(short_review(self.engine, self.audio, self.simplify, True), '')
