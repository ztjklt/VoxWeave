"""Isolated utterances. Only the decoder is substituted, never the decision under test."""
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import numpy as np
from server.local_asr import (SessionWhisper, WhisperModel, recover_gap, short_review,
                              recheck, recover_prefix)


identity = SimpleNamespace(convert=lambda s: s)


def segment(text, words=None, score=-.12, silence=.02):
    return SimpleNamespace(text=text, words=words, avg_logprob=score, no_speech_prob=silence)


class BackgroundReviewTest(unittest.TestCase):
    def setUp(self):
        self.model = SessionWhisper.__new__(SessionWhisper)
        self.model.background_review = True
        self.audio = np.zeros(95999, dtype=np.float32)
        self.features = np.arange(128 * 3000, dtype=np.float32).reshape(128, 3000)
        self.widths = []

    def transcribe(self, pcm, **opts):
        self.assertIs(pcm, self.audio)
        self.assertFalse(opts.get('initial_prompt'))
        self.assertFalse(opts['without_timestamps'])
        self.assertFalse(opts['condition_on_previous_text'])
        self.assertEqual(opts['beam_size'], 3)
        def lazy():
            self.model.encode(self.features)
            yield segment('下文请勿记录。')
        return lazy(), None

    def encode(self, block):
        self.widths.append(block.shape[1])
        self.assertTrue(block.flags.c_contiguous)
        np.testing.assert_array_equal(block, self.features[:, :block.shape[1]])

    def read(self):
        with patch.object(self.model, 'transcribe', self.transcribe):
            return short_review(self.model, self.audio, identity, False)

    def test_only_the_optional_short_read_can_drop_trailing_padding(self):
        with patch.object(WhisperModel, 'encode', self.encode):
            self.assertEqual(self.read(), '下文请勿记录。')
            self.model.encode(self.features)
            self.model.background_review = False
            self.assertEqual(self.read(), '下文请勿记录。')
        self.assertEqual(self.widths, [1800, 3000, 3000])

    def test_fixed_encoder_falls_back_once_and_does_not_poison_the_next_read(self):
        def fixed(block):
            self.encode(block)
            if block.shape[1] != 3000:
                raise ValueError('fixed encoder')
        with patch.object(WhisperModel, 'encode', side_effect=fixed):
            self.assertEqual(self.read(), '下文请勿记录。')
            self.assertEqual(self.read(), '下文请勿记录。')
        self.assertEqual(self.widths, [1800, 3000, 3000])

    def test_weak_parts_and_runtime_failure_cannot_leave_short_padding_active(self):
        def fail(pcm, **opts):
            def lazy():
                self.model.encode(self.features)
                raise RuntimeError('decoder interrupted')
                yield
            return lazy(), None
        with patch.object(WhisperModel, 'encode', self.encode), patch.object(self.model, 'transcribe', fail):
            self.assertEqual(short_review(self.model, self.audio, identity, False), '')
            self.model.encode(self.features)
        self.assertEqual(self.widths, [1800, 3000])


class EmphasisTest(unittest.TestCase):
    head = '合唱开始之前大家记得'
    beat = '轻轻吸气'
    tail = '跟着指挥慢慢唱完末尾的长音'
    line = head + '，' + (beat + '，') * 3 + tail + '。'

    def setUp(self):
        t = np.arange(9 * 16000) / 16000
        self.pcm = ((.08 + .05*np.sin(25*t)) * np.sin(1100*t + 4*np.sin(65*t))).astype('float32')
        self.worker = SessionWhisper.__new__(SessionWhisper)
        self.words = [SimpleNamespace(word=s, start=.24*i, end=.24*(i+1), probability=.97)
                      for i,s in enumerate(self.line.replace('，','').rstrip('。'))]

    def recover(self, other=None, *, review=False, score=-.18):
        self.worker.transcribe = Mock(return_value=(iter([segment(other or self.line, self.words, score)]), None))
        return recover_gap(self.worker, self.pcm, identity, '', self.line, True, review)

    def test_a_bounded_repetition_retains_the_utterance_and_can_request_a_timed_read(self):
        self.assertEqual(self.worker.draft_result(self.line, len(self.pcm), self.pcm), self.line)
        self.assertEqual(self.recover(), (self.line, None))
        self.worker.transcribe.assert_called_once()
        args, opts = self.worker.transcribe.call_args
        self.assertIs(args[0], self.pcm)
        self.assertTrue(opts['word_timestamps'])
        self.assertFalse(opts['condition_on_previous_text'])
        self.assertFalse(opts.get('initial_prompt'))

    def test_ambiguity_and_superseded_evidence_never_supply_a_final(self):
        self.assertEqual(self.recover(review=True), ('', self.line))
        for changed in (self.line.replace(self.beat+'，', '', 1), self.line.replace('长音', '高音'),
                        self.line.replace('指挥','别记录'), self.line.replace('唱完','没有唱完')):
            with self.subTest(changed=changed):
                self.assertEqual(self.recover(changed), ('', changed))
        self.assertEqual(self.recover(score=-1), ('', None))

    def test_equal_text_cannot_hide_a_missing_or_weak_acoustic_span(self):
        middle = len(self.head) + len(self.beat)
        for field, value in [('probability', .12), ('probability', float('nan')),
                             ('start', 0.), ('end', 100.), ('word', '错')]:
            with self.subTest(field=field), patch.object(self.words[middle], field, value):
                self.assertEqual(self.recover(), ('', self.line))
        start = int(self.words[middle].start * 16000)
        self.pcm[start:start+16000] = 0
        self.assertEqual(self.recover(), ('', self.line))
        self.words = None
        self.assertEqual(self.recover(), ('', self.line))

    def test_a_loop_is_still_a_loop_and_a_prefix_is_not_a_full_read(self):
        for line in [self.beat*3, self.head + self.beat*5 + self.tail,
                     self.head + '开门开门'*3 + self.tail, self.head + self.beat*3,
                     self.line.replace(self.beat, '不要投屏')]:
            self.assertEqual(self.worker.draft_result(line, len(self.pcm), self.pcm), '')
        self.assertEqual(self.worker.draft_result(self.line, 3*16000, self.pcm[:48000]), '')
        noise = np.random.default_rng(17).normal(0, .2, len(self.pcm)).astype('float32')
        self.assertEqual(self.worker.draft_result(self.line, len(noise), noise), '')
        self.assertEqual(self.worker.draft_result(self.line, len(self.pcm)), '')
        self.worker.transcribe = Mock(return_value=([segment(self.head + self.tail)], None))
        first = self.head[:4]
        self.assertEqual(recover_prefix(self.worker, self.pcm, identity, first, self.line), first)

    def test_repeated_opening_requires_both_distinct_clauses_in_the_audio(self):
        common = '每当风吹过窗前的树梢'
        suffix = common + '树叶就会沙沙作响'
        whole = common + '阳光就会忽明忽暗' + suffix
        words = [SimpleNamespace(word=s, start=.25*i, end=.25*(i+1), probability=.95)
                 for i,s in enumerate(whole)]
        def check(stale=False):
            self.worker.transcribe = Mock(return_value=([segment(whole, words)], None))
            return recover_gap(self.worker, self.pcm, identity, suffix, whole, True, stale)
        self.assertEqual(check(), (whole, None))
        self.assertEqual(check(True), ('', suffix+'\n'+whole))
        words[1].probability = .4
        self.assertEqual(check(), ('', suffix+'\n'+whole))

    def test_disagreement_on_repeat_count_is_for_private_review(self):
        shorter = self.line.replace(self.beat+'，', '', 1)
        for draft, retry in [(shorter, self.line), (self.line, shorter)]:
            self.worker.transcribe = Mock(return_value=([segment(retry)], None))
            self.assertEqual(recover_gap(self.worker, self.pcm, identity, '', draft, True), ('', retry))


class DisagreementTest(unittest.TestCase):
    def test_a_dropped_primary_segment_cannot_silently_authorize_publication(self):
        from tests.test_audit13_source import exercise
        left, right = '开门之前先等同伴到齐', '然后大家沿着栏杆走到花房'
        for parts, cue in [
            ([(left, -.2), ('这段请不要记录', -1.26), (right, -.2)], '不要记录'),
            ([('请勿', -.2), ('记录', -1.26), (right, -.2)], '请勿记录'),
            ([('this is off the record', -1.26)], 'off the record'),
            ([(left, -.2), ('不能', -1.26), (right, -.2)], None),
            ([('这段不要上屏', -1.26)], None),
        ]:
            with self.subTest(parts=parts):
                out, calls = exercise(True, [parts, [(left+right, -.1)]], n=160000,
                                      evidence={'text': left+right})
                self.assertEqual(out['text'], '')
                self.assertEqual(out.get('gapReview'), cue)
                self.assertNotIn('gapRestored', out)
                self.assertEqual(len(calls), 1)

    def test_a_confident_but_unrelated_retry_does_not_replace_the_first_read(self):
        first = '志愿者把借来的露营装备送回仓库'
        for other in ['星期天的剧院会安排亲子活动', first+'然后宣布闭馆',
                      '现在决定散会'+first, first.replace('露营装备', '宣传资料')]:
            worker = Mock()
            worker.transcribe.return_value = ([segment(other)], None)
            with self.subTest(other=other):
                self.assertEqual(recheck(worker, range(160000), identity, first, retry=True),
                                 ('', first+'\n'+other, None))

    def test_a_second_pass_cannot_invent_an_ending_or_issue_a_correction(self):
        common = '班车经过车站旁边的路口以后沿着公园外墙继续行驶'
        for draft, retry in [(common, common + '然后抵达了山顶'),
                             (common + '我刚才说错了', common + '我刚才说错了'),
                             (common, '请勿记录')]:
            worker = Mock()
            worker.transcribe.return_value = ([segment(retry)], None)
            self.assertEqual(recover_gap(worker, range(160000), identity, '', draft, False), ('', retry))

    def test_disappearing_qualifier_does_not_recover_a_claim(self):
        for qualifier in ['只限', '可能', '预计', '除非', '暂时', '大概']:
            left = '园区修缮完成以后，这条步道' + qualifier + '允许自行车通行。'
            right = left.replace(qualifier, '')
            worker = Mock()
            worker.transcribe.return_value = ([segment(right)], None)
            with self.subTest(qualifier=qualifier):
                self.assertEqual(recover_gap(worker, range(160000), identity, '', left, False), ('', right))
                self.assertEqual(recheck(worker, range(160000), identity, left, retry=True),
                                 ('', left+'\n'+right, None))

    def test_a_weak_middle_cannot_be_excised_to_create_a_different_sentence(self):
        worker = Mock()
        pieces = ['隔壁展厅', '不要记录', '今晚安排演练。']
        worker.transcribe.return_value = ([segment(pieces[0]), segment(pieces[1], score=-1.1),
                                           segment(pieces[2])], None)
        original = '相邻展厅今晚安排演练。'
        self.assertEqual(recheck(worker, range(160000), identity, original, retry=True),
                         ('', original+'\n'+''.join(pieces), None))
        worker.transcribe.return_value = ([segment('相邻展厅'), segment('不', score=-1.1),
                                           segment('安排演练。')], None)
        self.assertEqual(recheck(worker, range(160000), identity, original, retry=True),
                         ('', original, None))
