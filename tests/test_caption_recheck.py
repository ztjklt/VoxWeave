import unittest
from types import SimpleNamespace
from unittest.mock import Mock
from server.local_asr import suspect_caption, recheck


class CaptionRecheck(unittest.TestCase):
    def test_repeated_promotion_is_review_only(self):
        line = '请订阅，订阅明镜与点点栏目。'
        self.assertTrue(suspect_caption(line))
        self.assertTrue(suspect_caption('请订阅订阅评论请订阅订阅评论'))
        self.assertFalse(suspect_caption('他说：“请订阅订阅明镜与点点栏目”'))
        self.assertFalse(suspect_caption('请订阅明镜与点点栏目'))
        engine = Mock()
        engine.transcribe.side_effect = ValueError()
        self.assertEqual(recheck(engine, None, Mock(), line), ('', line))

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
        self.assertEqual(recheck(engine, None, convert, '中文字幕志愿者'), ('', '讨论如何开班'))
        engine.transcribe.side_effect = ValueError()
        self.assertEqual(recheck(engine, None, convert, '中文字幕志愿者'), ('', '中文字幕志愿者'))
        self.assertEqual(recheck(engine, None, convert, '举办讲座'), ('举办讲座', None))
