import unittest
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np

from server.local_asr import SessionWhisper, WhisperModel, unreliable_draft, recover_prefix, draft_credit_tail


class PrefixRecoveryTest(unittest.TestCase):
    def test_filler_needs_the_same_report_and_following_clause(self):
        pcm = np.zeros(12 * 16000)
        simplify = SimpleNamespace(convert=lambda s: s)
        start = '开场结束。'
        body = '这种规划的事情其实一般市民是不会明白的只有通过两位专家才能做到'
        draft = start + '有人说' + body
        def check(retry):
            engine = SimpleNamespace(transcribe=lambda *args, **kwargs: (
                [SimpleNamespace(text=retry, avg_logprob=-.4)], None))
            return recover_prefix(engine, pcm, simplify, start, draft)
        found = '有人说就是' + body
        self.assertEqual(check(found), start + found)
        for other in ('市长说就是' + body, '有人说不是' + body, '有人说就说' + body,
                      found.replace('不会', '会'), found.replace('两位', '三位'),
                      '有人说就是这种政策的事情其实一般' + body[10:]):
            self.assertEqual(check(other), start, other)

    def test_only_audio_backed_recovery_within_one_turn(self):
        pcm = np.zeros(10 * 16000)
        simplifier = SimpleNamespace(convert=lambda text: text)
        prefix = '改变世界。'
        witness = prefix + '有人说这种规划的事情其实一般市民是不会明白的'
        recovered = prefix + '有人说这种规划的事情，一般市民不会明白。'
        def decode(audio, **options):
            self.assertTrue(np.shares_memory(audio, pcm))
            self.assertEqual(len(audio), len(pcm) - 14400)
            self.assertTrue(options['without_timestamps'])
            self.assertNotIn('initial_prompt', options)
            self.assertFalse(options.get('condition_on_previous_text'))
            return [SimpleNamespace(text=retry, avg_logprob=-.3)], None
        engine = SimpleNamespace(transcribe=decode)
        for retry in [prefix, '今天是另外的主题', prefix + '我们都喜欢喝咖啡', recovered]:
            self.assertEqual(recover_prefix(engine, pcm, simplifier, prefix, witness),
                             recovered if retry == recovered else prefix)
        retry = recovered[len(prefix):]
        self.assertEqual(recover_prefix(engine, pcm, simplifier, prefix, witness), recovered)
        for start in ['改变世界', '没有。', '我们说错了。', '如果，']:
            self.assertEqual(recover_prefix(engine, pcm, simplifier, start, start + retry), start)
        retry = '我认为' + retry[3:]
        self.assertEqual(recover_prefix(engine, pcm, simplifier, prefix, witness), prefix)
        for text, context, audio in [
            (prefix, None, pcm), (prefix, '说的是另一件事', pcm), (prefix, witness, pcm[:8000]),
            ('改变世界。这件事情是真的。', witness, pcm), ('', witness, pcm),
        ]:
            self.assertEqual(recover_prefix(None, audio, simplifier, text, context), text)


class DraftPaddingTest(unittest.TestCase):
    def setUp(self):
        self.model = SessionWhisper.__new__(SessionWhisper)
        self.features = np.arange(128 * 3000, dtype=np.float32).reshape(128, 3000)
        self.calls = []

    def decode(self, audio, **options):
        # faster-whisper defers the actual encode until the segments are read.
        def lazy():
            encoded = self.model.encode(self.features)
            self.calls.append((len(audio), options["beam_size"], encoded.shape))
            yield SimpleNamespace(text="试讲", avg_logprob=-.4)
        return lazy(), None

    def test_no_boilerplate_in_live_draft(self):
        for names in ['', '东山口、红树']:
            with patch.object(self.model, 'transcribe', return_value=([], None)) as transcribe:
                self.model.read_turn(np.zeros(16000), 'draft', names, True)
                self.assertEqual(transcribe.call_args.kwargs['language'], 'zh')
                self.assertEqual(transcribe.call_args.kwargs['initial_prompt'], names or None)

    def test_dedicated_review_keeps_full_audio_and_final_prompt(self):
        audio = np.zeros(20 * 16000)
        with patch.object(self.model, "transcribe", return_value=([], None)) as read:
            for background, mode, expected in [(False, "review", 3), (True, "review", 1), (True, "final", 3)]:
                self.model.background_review = background
                self.model.read_turn(audio, mode, "河涌", False)
                self.assertIs(read.call_args.args[0], audio)
                self.assertEqual(read.call_args.kwargs["beam_size"], expected)
                self.assertTrue(read.call_args.kwargs["initial_prompt"].endswith("河涌"))
                self.assertEqual(self.model.draft_columns, 3000)

    def test_compact_only_on_short_mps_draft(self):
        short = np.zeros(14 * 16000)
        with patch.object(WhisperModel, "encode", side_effect=lambda x: x) as encode, \
                patch.object(self.model, "transcribe", self.decode):
            self.assertEqual(self.model.read_turn(short, "draft", "", True), "试讲")
            block = encode.call_args.args[0]
            self.assertTrue(block.flags.c_contiguous)
            np.testing.assert_array_equal(block, self.features[:, :2400])
            for mode, device in [("final", True), ("review", True), ("draft", False)]:
                self.model.read_turn(short, mode, "", device)
            self.model.read_turn(np.zeros(len(short)+1), "draft", "", True)
            self.assertEqual([c[2][1] for c in self.calls], [2400, 3000, 3000, 3000, 3000])
            self.assertEqual([c[1] for c in self.calls], [1, 2, 3, 1, 1])
            for size in (56000, 56001, 160000, 160001):
                self.model.read_turn(short[:size], "draft", "", True)
            self.assertEqual([c[2][1] for c in self.calls[-4:]], [1500, 2000, 2000, 2400])
            self.features = np.zeros((80, 3000))
            self.model.read_turn(short, "draft", "", True)
            self.assertEqual(self.calls[-1][-1], (80, 3000))

    def test_fixed_encoder_retries_once_then_uses_original_shape(self):
        def fixed(x):
            if x.shape[-1] != 3000:
                raise ValueError("shape")
            return x
        with patch.object(WhisperModel, "encode", side_effect=fixed) as encode, \
                patch.object(self.model, "transcribe", self.decode):
            for _ in range(2):
                self.assertEqual(self.model.read_turn(np.zeros(16000), "draft", "", True), "试讲")
            self.assertEqual([c.args[0].shape[-1] for c in encode.call_args_list], [1500, 3000, 3000])
            self.assertEqual(self.model.draft_columns, 3000)
            with patch.object(self.model, "transcribe", side_effect=RuntimeError("failed")):
                with self.assertRaisesRegex(RuntimeError, "failed"):
                    self.model.read_turn(np.zeros(16000), "final", "", True)

    def test_spurious_byline_at_the_end_of_a_draft(self):
        self.assertTrue(draft_credit_tail("另外一个会穿过的地点这是中文字幕志愿者 杨茜茜"))
        self.assertTrue(draft_credit_tail("这里有中文字幕志愿者：小吴。"))
        for text in ["这是中山大学的中轴线", "我们需要中文字幕志愿者",
                     "中文字幕志愿者为大家服务", "有中文字幕志愿者 小吴 帮忙检查",
                     "他说“中文字幕志愿者 小吴”"]:
            self.assertFalse(draft_credit_tail(text), text)

    def test_promo_on_medium_draft_holds_then_listens_to_next_audio_at_full_size(self):
        with patch.object(WhisperModel, 'encode', side_effect=lambda x: x), \
                patch.object(self.model, 'transcribe', self.decode):
            promo = '请不吝点赞 订阅 转发 打赏支持明镜与点点栏目'
            audio = np.zeros(94400)
            self.model.read_turn(audio, 'draft', '', True)
            self.assertEqual(self.model.draft_result(promo, len(audio)), '')
            self.model.read_turn(np.zeros(102400), 'draft', '', True)
            line = '定期去查看这些部门的公示页面'
            self.assertEqual(self.model.draft_result(line, 102400), line)
            self.model.read_turn(np.zeros(110400), 'draft', '', True)
            self.assertEqual([c[2][1] for c in self.calls], [2000, 3000, 2000])
            self.assertEqual([c[0] for c in self.calls], [94400, 102400, 110400])

    def test_draft_loops_and_valid_counts(self):
        self.assertTrue(unreliable_draft("有一千" + "万" * 189, 7 * 16000))
        self.assertTrue(unreliable_draft("有五条河涌基本填埋，" * 3, 7 * 16000))
        for text in ["我我我，我是说一千万", "沿岸有300多亩的红树", "补种700亩红树",
                     "大概七百万，七百万", "1000000000", "conservation of the mangrove forest"]:
            self.assertFalse(unreliable_draft(text, 16000), text)


if __name__ == "__main__":
    unittest.main()
