import unittest
from types import SimpleNamespace
from unittest.mock import Mock
from server.local_asr import looping_decode, review_loop, SessionWhisper


class LoopReviewTests(unittest.TestCase):
    def test_rapid_periodic_output_is_never_a_live_caption(self):
        for line in ('甲乙、' * 34, '打开这个窗口进行修改。' * 4, '先看一下' + '请注意，' * 11):
            with self.subTest(line=line):
                self.assertTrue(looping_decode(line, 2 * 16000))
                self.assertEqual(SessionWhisper.draft_result(SimpleNamespace(), line, 2 * 16000), '')

    def test_short_counting_and_emphasis_are_untouched(self):
        for line in ['三二一、三二一，开始', '很重要、很重要、很重要。', '请看这个地方。' * 3,
                     '十二、二十一、一百二十三、四百五十六', '010101010101010101010101']:
            self.assertFalse(looping_decode(line, 7 * 16000))

    def test_an_alternate_interpretation_is_review_only_and_no_context_is_sent(self):
        engine, converter = Mock(), SimpleNamespace(convert=lambda s:s)
        first = '稍等一下' * 10
        other = '先看看原来的安排。'
        engine.transcribe.return_value = ([SimpleNamespace(text=other, avg_logprob=-.4)], None)
        self.assertEqual(review_loop(engine, bytes(45000), converter, first), first + '\n' + other)
        self.assertIsNone(engine.transcribe.call_args.kwargs['initial_prompt'])
        for bad in ['!!!', '啊呀' * 35, first]:
            engine.transcribe.return_value = ([SimpleNamespace(text=bad, avg_logprob=-.4)], None)
            self.assertEqual(review_loop(engine, bytes(45000), converter, first), first)
        engine.transcribe.side_effect = ValueError()
        self.assertEqual(review_loop(engine, bytes(45000), converter, first), first)
