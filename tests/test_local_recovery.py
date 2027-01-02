import unittest
from types import SimpleNamespace
from unittest.mock import Mock, patch

from server.local_asr import SessionWhisper, WhisperModel


def decoded(text, logp=-1.3, silence=.02):
    return SimpleNamespace(sequences_ids=[[text]], no_speech_prob=silence), logp, 0, 1


class EnglishRecoveryTest(unittest.TestCase):
    def setUp(self):
        self.engine = SessionWhisper.__new__(SessionWhisper)
        self.engine.model = Mock()
        self.engine.model.detect_language.return_value = [[('<|en|>', .98)]]
        self.engine.rescue_samples = 32000
        self.tokenizer = SimpleNamespace(
            language_code='zh', language=7, tokenizer=SimpleNamespace(token_to_id=lambda tag: 8),
            decode=lambda parts: ''.join(parts))
        self.primary = decoded('Planning')
        self.secondary = decoded('Planning for the presentation.', -.3)
        self.encoding = object()

    def run_decode(self, original, other):
        with patch.object(WhisperModel, 'generate_with_fallback', side_effect=[original, other]) as gen, \
                patch.object(self.engine, 'get_prompt', return_value=['clean']) as prompt:
            result = self.engine.generate_with_fallback(self.encoding, ['original'], self.tokenizer, object())
        self.assertEqual((self.tokenizer.language_code, self.tokenizer.language), ('zh', 7))
        self.gen, self.prompt = gen, prompt
        return result

    def test_reuses_only_this_encoding_with_a_clean_prompt(self):
        self.assertIs(self.run_decode(self.primary, self.secondary), self.secondary)
        self.engine.model.detect_language.assert_called_once_with(self.encoding)
        self.assertEqual(self.gen.call_count, 2)
        for call in self.gen.call_args_list:
            self.assertIs(call.args[0], self.encoding)
        tk = self.gen.call_args.args[2]
        self.assertEqual((tk.language_code, tk.language), ('en', 8))
        self.prompt.assert_called_once_with(tk, [], without_timestamps=True)

    def test_no_retry_for_an_accepted_turn_or_restricted_first_hypothesis(self):
        for original in [decoded('正常陈述', -1.249), decoded('保密'), decoded('15%'), decoded('not now'),
                         decoded('不要记录'), decoded('I can’t agree'), decoded('低音', float('nan'))]:
            self.assertIs(self.run_decode(original, self.secondary), original)
            self.assertEqual(self.gen.call_count, 1)
        self.engine.model.detect_language.assert_not_called()

    def test_low_language_confidence_or_detector_failure_is_inert(self):
        for prediction in [[('<|en|>', .94)], [('<|zh|>', .99)], [('<|en|>', float('nan'))], []]:
            self.engine.model.detect_language.return_value = [prediction]
            self.assertIs(self.run_decode(self.primary, self.secondary), self.primary)
            self.assertEqual(self.gen.call_count, 1)
        self.engine.model.detect_language.side_effect = RuntimeError('unavailable')
        self.assertIs(self.run_decode(self.primary, self.secondary), self.primary)

    def test_never_uses_sensitive_uncertain_or_empty_retry(self):
        for other in [decoded('unsure', -.85), decoded('noise', -.2, .35), decoded('quiet', -.1, float('nan')),
                      decoded('repeat', float('nan')), decoded('?', -.2), RuntimeError('unavailable')]:
            self.assertIs(self.run_decode(self.primary, other), self.primary)
        for s in ['Please stop recording', 'Keep it private', 'negative', 'off the record', 'fifty', '11', '没有', '撤回']:
            self.assertIs(self.run_decode(self.primary, decoded(s, -.1)), self.primary)

    def test_scope_and_failure_cleanup_on_the_lazy_stream(self):
        seen = []
        self.engine.fixed_size = True  # Exercise a single pass, including for drafts.

        def stream(*args, **kwargs):
            def segments():
                seen.append(self.engine.rescue_samples)
                raise RuntimeError('decode unavailable')
                yield
            return segments(), None
        with patch.object(self.engine, 'transcribe', stream):
            for mode, hints, metal, size in [('draft', '', True, 32000), ('review', '', True, 32000),
                                             ('final', '', False, 32000), ('final', '场次词', True, 32000),
                                             ('final', '', True, 400000), ('final', '', True, 32000)]:
                with self.assertRaises(RuntimeError):
                    self.engine.read_turn(range(size), mode, hints, metal)
                self.assertEqual(self.engine.rescue_samples, 0)
        self.assertEqual(seen, [0, 0, 0, 0, 0, 32000])
