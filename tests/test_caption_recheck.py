import unittest
from types import SimpleNamespace
from unittest.mock import Mock
from server.local_asr import suspect_caption, meaningful, recheck, initial_prompt, low_confidence


class CaptionRecheck(unittest.TestCase):
    def test_repeated_promotion_is_review_only(self):
        line = '请订阅，订阅明镜与点点栏目。'
        self.assertTrue(suspect_caption(line))
        self.assertTrue(suspect_caption('请订阅订阅评论请订阅订阅评论'))
        self.assertFalse(suspect_caption('他说：“请订阅订阅明镜与点点栏目”'))
        self.assertFalse(suspect_caption('请订阅明镜与点点栏目'))
        engine = Mock()
        engine.transcribe.side_effect = ValueError()
        self.assertEqual(recheck(engine, None, Mock(), line), ('', line, None))

    def test_only_whole_signatures_are_held(self):
        self.assertTrue(suspect_caption('优优独播剧场。'))
        self.assertFalse(suspect_caption('刚才说的是优优独播剧场。'))
        for value in ('中文字幕志愿者', '字幕志愿者小吴', '请不吝点赞 订阅 转发 打赏支持明镜与点点栏目'):
            self.assertTrue(suspect_caption(value))
        for value in ('志愿者在这里', '字幕志愿者帮忙检查了整场演讲的字幕', '他说请不吝点赞订阅', '我们讨论字幕由谁提供'):
            self.assertFalse(suspect_caption(value))

    def test_second_pass_stays_a_draft(self):
        engine = Mock()
        convert = Mock()
        convert.convert.side_effect = lambda s: s
        engine.transcribe.return_value = ([SimpleNamespace(text='讨论如何开班', avg_logprob=-0.3)], None)
        self.assertEqual(recheck(engine, None, convert, '中文字幕志愿者'), ('', '讨论如何开班', None))
        engine.transcribe.side_effect = ValueError()
        self.assertEqual(recheck(engine, None, convert, '中文字幕志愿者'), ('', '中文字幕志愿者', None))
        self.assertEqual(recheck(engine, None, convert, '举办讲座'), ('举办讲座', None, None))

    def test_punctuation_only_hallucinations_are_dropped(self):
        for value in ('!!!', '???', '…', '◆?◆?◆?', '❖?❖?♡3❖?', '❖?❖?♡A❖?', '   ', ''):
            self.assertFalse(meaningful(value))
        for value in ('好', 'OK', '2026年', '第一点'):
            self.assertTrue(meaningful(value))

    def test_short_replies_survive_the_noise_filter(self):
        for value in ('7', ' 1。', 'A', 'X！', '3%', '３％', '５', '１２', '-5', '1.5%', 'B。'):
            with self.subTest(value=value):
                self.assertTrue(meaningful(value))

    def test_short_replies_survive_caption_recheck(self):
        engine = Mock()
        convert = Mock()
        convert.convert.side_effect = lambda s: s
        engine.transcribe.return_value = ([SimpleNamespace(text='3%', avg_logprob=-0.2)], None)
        self.assertEqual(recheck(engine, None, convert, '中文字幕志愿者'), ('', '3%', None))

    def test_prompt_and_weighted_retry(self):
        full = initial_prompt('语音模型')
        self.assertEqual(initial_prompt(full), full)
        self.assertFalse(low_confidence([]))
        self.assertFalse(low_confidence([SimpleNamespace(text='清楚', avg_logprob=0)]))
        self.assertTrue(low_confidence([SimpleNamespace(text='置信度太低', avg_logprob=-1)]))
        convert = SimpleNamespace(convert=lambda s: s)
        engine = Mock()
        engine.transcribe.return_value = ([SimpleNamespace(text='模型', avg_logprob=-.2)], None)
        self.assertEqual(recheck(engine, None, convert, '模形', full, True), ('模型', None, '模形'))
        self.assertEqual(engine.transcribe.call_args.kwargs['beam_size'], 5)
        self.assertEqual(engine.transcribe.call_args.kwargs['initial_prompt'], full)

    def test_disputed_number_negation_or_privacy_stays_off_screen(self):
        engine = Mock()
        convert = SimpleNamespace(convert=lambda s: s)
        for original, other in [('增长3%', '增长30%'), ('没有通过', '通过'), ('不要公开内容', '公开内容'), ('仅供内部参考', '供参考')]:
            with self.subTest(original=original):
                engine.transcribe.return_value = ([SimpleNamespace(text=other, avg_logprob=-.25)], None)
                self.assertEqual(recheck(engine, None, convert, original, retry=True),
                                 ('', original + '\n' + other, None))
        for noise in ('???', '◆?◆?◆?', ''):
            engine.transcribe.return_value = ([SimpleNamespace(text=noise, avg_logprob=-.3)], None)
            self.assertEqual(recheck(engine, None, convert, '3%', retry=True), ('3%', None, None))
            self.assertEqual(recheck(engine, None, convert, '中文字幕志愿者'), ('', '中文字幕志愿者', None))
