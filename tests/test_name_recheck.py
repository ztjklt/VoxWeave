import unittest
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np

from server.local_asr import recheck_name, recover_prefix


class NameRecheckTest(unittest.TestCase):
    def setUp(self):
        self.audio = np.full(4 * 16000, .22, dtype=np.float32)
        self.audio[:3200] = .004
        self.original = '我们给项目取了个名字，叫晨光青园。'
        self.alternate = '我们给项目取了个名字，叫晨光清园。'
        self.converter = SimpleNamespace(convert=lambda s: s)
        self.engine = Mock()

    def read(self, first, second=None, score=-.3):
        self.engine.transcribe.side_effect = [
            ([SimpleNamespace(text=value, avg_logprob=score, no_speech_prob=.04)], None)
            for value in [first, second or first]]
        return recheck_name(self.engine, self.audio, self.converter, self.original)

    def test_both_reads_retain_the_recording_end_and_the_complete_context(self):
        self.assertEqual(self.read(self.alternate), self.alternate)
        calls = self.engine.transcribe.call_args_list
        self.assertEqual(len(calls), 2)
        for n, call in enumerate(calls):
            self.assertTrue(np.shares_memory(call.args[0], self.audio))
            np.testing.assert_equal(call.args[0], self.audio[160 * (10 + n):])
            self.assertFalse(call.kwargs['condition_on_previous_text'])
            self.assertEqual(call.kwargs['initial_prompt'], '以下是普通话访谈，使用简体中文。')

    def test_disagreement_changed_context_or_protected_meaning_keeps_original(self):
        self.assertEqual(self.read(self.alternate, self.original), self.original)
        self.assertEqual(self.read(self.alternate, score=-1.4), self.original)
        for text in ['晨光清园', '晨光清泉', '晨光三园', '晨光无园', '晨光保密',
                     '晨光取消', '晨光撤回', '晨光未园', '晨光不园']:
            value = self.alternate.replace('晨光清园', text)
            if text == '晨光清园':
                value = value.replace('项目', '作品')
            self.assertEqual(self.read(value), self.original)
        self.engine.transcribe.side_effect = RuntimeError('unavailable')
        self.assertEqual(recheck_name(self.engine, self.audio, self.converter, self.original), self.original)

    def test_no_retry_on_conversation_privacy_numbers_or_no_leading_pause(self):
        for line in ['明天去晨光青园。', '保密' + self.original, '这句不要上屏，' + self.original,
                     '更正' + self.original, '大约三个人' + self.original, self.original + '后来改了。']:
            self.assertEqual(recheck_name(self.engine, self.audio, self.converter, line), line)
        for level in (.22, .0004):
            self.audio.fill(level)
            self.assertEqual(recheck_name(self.engine, self.audio, self.converter, self.original), self.original)
        self.engine.transcribe.assert_not_called()

    def test_short_prefix_recovery_must_preserve_protected_values(self):
        prefix = '继续说。'
        body = '我们收到的设备清单里记录了这件事情，内容是'
        for a, b in [('3.6元', '36元'), ('10米', '10厘米'), ('-7%', '7%'),
                     ('不公开', '公开'), ('撤回', '撤销'), ('必须保密', '可以传阅')]:
            retry = prefix + body + b
            self.engine.transcribe.return_value = ([SimpleNamespace(text=retry, avg_logprob=-.2)], None)
            self.assertEqual(recover_prefix(self.engine, np.zeros(8 * 16000), self.converter,
                                            prefix, prefix + body + a), prefix)
