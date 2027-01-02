import unittest
from types import SimpleNamespace
from unittest.mock import Mock
import numpy as np
from server.local_asr import recover_gap


class GapRecoveryTest(unittest.TestCase):
    def setUp(self):
        self.audio = np.zeros(12 * 16000, dtype=np.float32)
        self.simplify = SimpleNamespace(convert=lambda s: s)
        self.engine = Mock()
        self.lead = '两组共有36位选手，'
        self.end = '比赛结束之后所有的参赛代表回到自己的训练基地。'
        self.full = self.lead + self.end

    def decode(self, value, original='', seen=None, confidence=-.23, silence=.04):
        self.engine.transcribe.return_value = (iter([SimpleNamespace(
            text=value, avg_logprob=confidence, no_speech_prob=silence)]), None)
        return recover_gap(self.engine, self.audio, self.simplify, original,
                           self.full if seen is None else seen, True)

    def test_empty_final_needs_a_fresh_unprompted_decoding_of_the_same_audio(self):
        candidate = self.full.replace('选手，', '选手。')
        self.assertEqual(self.decode(candidate), (candidate, None))
        self.engine.transcribe.assert_called_once()
        args, opts = self.engine.transcribe.call_args
        self.assertIs(args[0], self.audio)
        self.assertFalse(opts.get('initial_prompt'))
        self.assertFalse(opts['without_timestamps'])
        self.assertFalse(opts['condition_on_previous_text'])

    def test_restore_only_if_the_same_pass_also_heard_the_complete_final(self):
        self.assertEqual(self.decode(self.full, self.end), (self.full, None))
        changed = self.full.replace('训练基地', '旅游城市')
        self.assertEqual(self.decode(changed, self.end), (self.end, None))

    def test_no_replacement_for_ordinary_finals_or_unwitnessed_audio(self):
        for original, seen in [(self.full, self.full), ('', ''), ('', '边界很短'),
                               ('优优独播剧场。', self.full)]:
            self.assertEqual(self.decode(self.full, original, seen), (original, None))
        self.audio = self.audio[:8000]
        self.assertEqual(self.decode(self.full), ('', None))
        self.engine.transcribe.assert_not_called()

    def test_quantity_or_polarity_disagreement_only_goes_to_review(self):
        for new in [self.full.replace('36', '37'), self.full.replace('回到', '没有回到'),
                    self.full.replace('结束', '取消')]:
            self.assertEqual(self.decode(new), ('', new))

    def test_no_lost_decimal_unit_or_withdrawal(self):
        for left, right in [('3.6元', '36元'), ('36元', '36美元'), ('-5%', '5%'),
                            ('保密', '保底'), ('撤回', '撤销')]:
            a = '开会时我曾提到' + left + self.end
            b = '开会时我曾提到' + right + self.end
            self.assertEqual(self.decode(b, self.end, a), ('', self.end + '\n' + b))

    def test_superseded_evidence_cannot_confirm_a_final(self):
        self.decode(self.full)
        self.engine.transcribe.return_value = ([SimpleNamespace(
            text=self.full, avg_logprob=-.3, no_speech_prob=.03)], None)
        self.assertEqual(recover_gap(self.engine, self.audio, self.simplify, '', self.full, True,
                                     review_only=True), ('', self.full))

    def test_noise_loops_or_weak_retries_never_reach_the_canvas(self):
        for text in ['优优独播剧场。', '广播' * 80, '']:
            self.assertEqual(self.decode(text), ('', None))
        self.assertEqual(self.decode(self.full, confidence=-1.3), ('', None))
        self.assertEqual(self.decode(self.full, silence=.9), ('', None))
        self.engine.transcribe.side_effect = RuntimeError('local')
        self.assertEqual(self.decode(self.full), ('', None))


class ScreenSpeechScopeTest(unittest.TestCase):
    def test_independent_decode_cannot_drop_or_move_a_request_not_to_play_it(self):
        from server.local_asr import _projection_scope, same_recovery_marks
        for command in ['上一句先不要放出来。', '下面这句别放出来。', '先别把下面这句话放出来。',
                        '先别播出去，地点在西侧门。', '这段，别把它放出来。']:
            self.assertIsNotNone(_projection_scope(command), command)
            self.assertFalse(same_recovery_marks(command, '请正常放映。'), command)
        self.assertFalse(same_recovery_marks('上句先别放出来', '下句先别放出来'))

    def test_protect_the_order_and_target_when_speech_is_read_again(self):
        from server.local_asr import _projection_scope, same_recovery_marks
        for order in ['下一句不要在白板上显示。', '下面这句先不要给观众看。', '请别把我接下来讲的这句话投出来。',
                      '下一句保密。', '我下面讲的这句，不要上屏。', '下一句先别发到大屏上。']:
            self.assertTrue(_projection_scope(order), order)
            self.assertFalse(same_recovery_marks(order, '周日车站开放。'), order)
        self.assertFalse(same_recovery_marks('下句先别播出', '上句先别播出'))
        for ordinary in ['下句不要投票。', '票据投入打印机。', '普通说明显示在屏幕上。']:
            self.assertIsNone(_projection_scope(ordinary), ordinary)
