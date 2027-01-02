"""Only synthetic unit vectors and artificial 100 ms energy blocks. No model."""
import unittest
from unittest.mock import Mock

import numpy as np

from server.local_asr import Speakers


def unit(x, y):
    return np.array([x, y, np.sqrt(max(0., 1. - x*x - y*y))])


def roster(*centers, stable=()):
    model = Speakers.__new__(Speakers)
    model.centers = list(centers)
    model.stable = set(stable)
    model.pending = []
    return model


def blocks(*levels):
    return np.repeat(np.array(levels, dtype=np.float32), 1600)


def continuous_turns():
    """One sequence. Keep the same roster across conflicts and clear replies."""
    model = roster()
    voices = np.eye(6)
    for _ in range(2):
        for i, voice in enumerate(voices):
            yield 'establish', (i+1, None), model.enroll((voice, None, None), 48000)
    audio = np.full(80000, .1, dtype=np.float32)
    for i, voice in enumerate(voices):
        other = voices[(i+1) % len(voices)]
        mixed = (voice + other) / np.sqrt(2.)
        first = (voice + .25 * other) / np.sqrt(1.0625)
        last = (other + .25 * voice) / np.sqrt(1.0625)
        yield 'tie', (None, 'uncertain'), model.enroll((mixed, None, None), 19200)
        model.embedding = Mock(side_effect=[voice, first, last])
        yield 'switch', (None, 'change'), model.match(audio)
        yield 'clear', (i+1, None), model.enroll((first, None, None), 19200)


class ShortSpeech(unittest.TestCase):
    def test_first_and_later_new_voices_share_the_same_minimum(self):
        for centers in ([], [unit(0, 1)]):
            model = roster(*centers)
            self.assertEqual(model.enroll((unit(1, 0), None, None), 23999), (None, 'short'))
            self.assertEqual(len(model.centers), len(centers))
            self.assertEqual(model.enroll((unit(1, 0), None, None), 24000), (len(centers)+1, None))

    def test_padding_and_a_pause_cannot_supply_enrollment_evidence(self):
        # 300 ms lead, 800 ms active with a brief pause, 400 ms release.
        audio = blocks(*([0]*3 + [.2]*4 + [0]*2 + [.2]*4 + [0]*4))
        model = roster()
        model.embedding = Mock(return_value=unit(1, 0))
        self.assertEqual(model.match(audio), (None, 'short'))
        self.assertFalse(model.centers)
        original = unit(1, 0)
        model = roster(original, stable={0})
        model.embedding = Mock(return_value=unit(.82, .1))
        self.assertEqual(model.match(audio), (1, None))
        self.assertIs(model.centers[0], original)

    def test_brief_match_needs_an_established_voice_and_cannot_move_it(self):
        original = unit(1, 0)
        model = roster(original)
        reply = (unit(.91, .1), None, None)
        self.assertEqual(model.enroll(reply, 19200), (None, 'short'))
        self.assertFalse(model.stable)
        self.assertIs(model.centers[0], original)
        self.assertEqual(model.enroll((original, None, None), 32000), (1, None))
        established = model.centers[0]
        self.assertEqual(model.enroll(reply, 19200), (1, None))
        self.assertIs(model.centers[0], established)
        self.assertFalse(model.pending)

    def test_weak_brief_match_is_inconclusive_even_if_already_known(self):
        original = unit(1, 0)
        model = roster(original, stable={0})
        for score in (.4, .52, .65):
            self.assertEqual(model.enroll((unit(score, .1), None, None), 18000),
                             (None, 'uncertain'))
        self.assertIs(model.centers[0], original)
        self.assertEqual(model.enroll((unit(.1, .1), None, None), 18000), (None, 'short'))

    def test_too_little_audio_never_reuses_a_number(self):
        model = roster(unit(1, 0), stable={0})
        model.embedding = Mock(return_value=unit(1, 0))
        for audio in (np.full(15999, .1), blocks(*([0]*3 + [.2]*5 + [0]*4))):
            self.assertEqual(model.match(audio), (None, 'short'))
        model.embedding.assert_not_called()
        self.assertEqual(model.enroll((unit(1, 0), None, None), 15999), (None, 'short'))

    def test_a_held_voice_can_veto_a_reply_but_cannot_be_confirmed_by_it(self):
        original = unit(1, 0)
        model = roster(original, stable={0})
        held, reply = unit(.45, 0), unit(.70, 0)
        self.assertGreater(float(held @ reply), .90)
        self.assertEqual(model.enroll((held, None, .8), 96000), (1, 'uncertain'))
        for duration, ends in [(19200, None), (28800, None), (96000, .80)]:
            self.assertEqual(model.enroll((reply, None, ends), duration), (None, 'uncertain'))
        self.assertEqual(len(model.pending), 1)
        self.assertEqual(len(model.centers), 1)
        self.assertIs(model.centers[0], original)
        self.assertEqual(model.enroll((unit(.55, 0), None, .8), 96000), (2, None))
        self.assertFalse(model.pending)

    def test_veto_expires_with_the_candidate_and_does_not_cross_sessions(self):
        original = unit(1, 0)
        model, fresh = [roster(original, stable={0}) for _ in range(2)]
        model.enroll((unit(.45, 0), None, .8), 96000)
        reply = (unit(.70, 0), None, None)
        self.assertEqual(fresh.enroll(reply, 19200), (1, None))
        for _ in range(11):
            model.enroll((None, 'short'), 4000)
        self.assertEqual(model.enroll(reply, 19200), (None, 'uncertain'))
        self.assertEqual(model.enroll(reply, 19200), (1, None))
        self.assertFalse(model.pending)

    def test_confirmed_record_is_not_a_rival(self):
        model = roster(unit(1, 0), stable={0})
        self.assertEqual(model.enroll((unit(.54, 0), None, .8), 96000), (1, None))
        self.assertEqual(model.enroll((unit(.60, 0), None, None), 19200), (1, None))

    def test_two_weak_edges_cannot_shift_a_stable_center_toward_a_held_voice(self):
        original = unit(1, 0)
        model = roster(original, stable={0})
        self.assertEqual(model.enroll((unit(.45, 0), None, .42), 96000), (1, 'uncertain'))
        self.assertEqual(model.enroll((unit(.55, 0), None, .42), 96000), (None, 'uncertain'))
        self.assertIs(model.centers[0], original)
        self.assertEqual(len(model.pending), 1)


class CompetingVoices(unittest.TestCase):
    def setUp(self):
        self.a, self.b = unit(1, 0), unit(0, 1)

    def test_interleaved_conflicts_never_rename_the_following_reply(self):
        observed = list(continuous_turns())
        self.assertEqual(len(observed), 30)
        self.assertEqual([(kind, wanted, got) for kind, wanted, got in observed if wanted != got], [])

    def test_tie_or_small_lead_cannot_select_by_insertion_order_or_start_a_cluster(self):
        for order in [(self.a, self.b), (self.b, self.a)]:
            model = roster(*order, stable={0, 1})
            for scores in [(.70, .70), (.67, .60), (.55, .49), (.45, .42)]:
                for samples in [19200, 32000, 96000, 96000]:
                    result = model.enroll((unit(*scores), None, .85), samples)
                    self.assertEqual(result, (None, 'uncertain'))
            self.assertFalse(model.pending)
            self.assertEqual(len(model.centers), 2)
            for before, after in zip(order, model.centers):
                self.assertIs(before, after)

    def test_large_lead_and_a_distinct_new_voice_are_preserved(self):
        model = roster(self.a, self.b, stable={0, 1})
        self.assertEqual(model.enroll((unit(.28, .89), None, None), 19200), (2, None))
        self.assertEqual(model.enroll((unit(.74, .47), None, .76), 96000), (1, None))
        self.assertEqual(model.enroll((unit(.05, .05), None, None), 48000), (3, None))

    def test_different_decisive_edges_override_the_full_turn_even_when_edges_are_similar(self):
        first, last = unit(.95, .24), unit(.24, .95)
        self.assertGreater(float(first @ last), .38)
        for edges in [(first, last), (last, first)]:
            model = roster(self.a, self.b)
            model.embedding = Mock(side_effect=[unit(.90, .26), *edges])
            result = model.analyze(np.full(96000, .1))
            self.assertEqual(model.embedding.call_count, 3)
            self.assertFalse(model.stable)
            self.assertEqual(model.enroll(result, 96000), (None, 'change'))
            self.assertFalse(model.pending)
            self.assertFalse(model.stable)
            self.assertIs(model.centers[0], self.a)
            self.assertIs(model.centers[1], self.b)

    def test_aggregate_and_matching_edges_in_conflict_is_not_proof_of_a_switch(self):
        model = roster(self.a, self.b)
        model.embedding = Mock(side_effect=[unit(.90, .26), unit(.24, .95), unit(.16, .89)])
        self.assertEqual(model.match(np.full(96000, .1)), (None, 'uncertain'))
        self.assertFalse(model.stable)
        self.assertIs(model.centers[0], self.a)

    def test_failed_feature_on_an_eligible_edge_keeps_the_turn_unassigned(self):
        model = roster(self.a, self.b)
        model.embedding = Mock(side_effect=[self.a, self.a, None])
        self.assertEqual(model.match(np.full(96000, .1)), (None, 'uncertain'))
        self.assertFalse(model.stable)

    def test_analysis_cannot_override_a_review_or_read_the_roster_before_commit(self):
        model = roster()
        model.embedding = Mock(side_effect=[self.a, unit(.95, .24), unit(.24, .95)])
        result = model.analyze(np.full(96000, .1))
        self.assertFalse(model.centers)
        model.centers = [self.a, self.b]
        self.assertEqual(model.enroll(result, 96000), (None, 'change'))
        self.assertEqual(model.enroll((self.a, 'uncertain', .8), 96000), (None, 'uncertain'))
        self.assertFalse(model.stable)
        self.assertFalse(model.pending)

    def test_a_clear_turn_can_still_follow_conflict_without_inheriting_it(self):
        model = roster(self.a, self.b)
        model.embedding = Mock(side_effect=[self.a, self.a, self.b, self.b, self.b, self.b])
        self.assertEqual(model.match(np.full(96000, .1)), (None, 'change'))
        self.assertEqual(model.match(np.full(96000, .1)), (2, None))
        self.assertEqual(model.stable, {1})
        self.assertEqual(model.embedding.call_count, 6)


class ReturnEvidence(unittest.TestCase):
    def setUp(self):
        self.a, self.b = unit(1, 0), unit(0, 1)

    def test_tied_observations_do_not_confirm_each_other(self):
        model = roster(self.a, self.b)
        tied = unit(.46, .43)
        for _ in range(16):
            self.assertEqual(model.enroll((tied, None, 1., 45, (tied, tied)), 96000),
                             (None, 'uncertain'))
        self.assertEqual(len(model.centers), 2)
        self.assertFalse(model.stable)
        self.assertEqual(len(model.pending), 13)
        self.assertTrue(all(entry[1] is None for entry in model.pending))

    def test_independent_clear_return_can_resolve_a_held_tie(self):
        model = roster(self.a, self.b)
        tied, clear = unit(.46, .43), unit(.55, .12)
        self.assertEqual(model.enroll((tied, None, 1., 45, (tied, tied)), 96000),
                         (None, 'uncertain'))
        self.assertEqual(model.enroll((clear, None, 1., 45, (clear, clear)), 96000),
                         (3, None))
        self.assertIs(model.centers[0], self.a)
        self.assertIs(model.centers[1], self.b)
        self.assertFalse(model.pending)
        self.assertFalse(model.stable)
        self.assertIs(model.support[2][0], clear)

    def test_distinct_voice_must_beat_both_original_competitors(self):
        model = roster(self.a, stable={0})
        first = unit(.62, 0)
        second = np.array([.45, np.sqrt(1 - .45**2 - .535**2), .535])
        self.assertEqual(model.enroll((first, None, .8), 96000), (1, None))
        # Only the second turn, taken in isolation, would favor a split.
        self.assertGreater(first @ second, model.centers[0] @ second + .14)
        self.assertLess(first @ second, self.a @ first + .14)
        self.assertEqual(model.enroll((second, None, .8), 96000), (1, None))
        self.assertEqual(len(model.centers), 1)

    def test_consensus_allows_a_read_only_reply_and_needs_a_recent_witness(self):
        model = roster(self.a)
        self.assertEqual(model.enroll((unit(.6, 0), None, None), 48000), (1, None))
        center = model.centers[0]
        v = unit(.33, 0)
        self.assertTrue(.38 < center @ v < .52)
        reply = (v, None, None, 12, None)
        self.assertEqual(model.enroll(reply, 32000), (1, None))
        self.assertIs(model.centers[0], center)
        total, last = model.support[0]
        np.testing.assert_allclose(total, self.a + unit(.6, 0))
        np.testing.assert_allclose(last, unit(.6, 0))
        model.support[0] = (total, self.b)
        self.assertEqual(model.enroll(reply, 32000), (1, 'uncertain'))
        self.assertIs(model.centers[0], center)

    def test_alternative_stable_mean_or_held_voice_can_block_a_weak_reply(self):
        model = roster(self.a, self.b, stable={0, 1})
        v = unit(.48, 0)
        mean = unit(.8, 0)
        model.support = {0: (mean * 2, mean), 1: (v * 2, v)}
        reply = (v, None, None, 12, None)
        self.assertEqual(model.enroll(reply, 32000), (1, 'uncertain'))
        model.support.pop(1)
        self.assertEqual(model.enroll(reply, 32000), (1, None))
        # A credible rival below the strong split threshold should
        # prevent automatic confirmation, retaining the old review hint.
        held = np.array([.45, -np.sqrt(1 - .45**2 - .42**2), .42])
        self.assertTrue(.52 < held @ v < .66)
        self.assertEqual(model.enroll((held, None, .8), 96000), (1, 'uncertain'))
        self.assertEqual(model.enroll(reply, 32000), (1, 'uncertain'))
        self.assertEqual(len(model.pending), 1)
        self.assertIs(model.centers[0], self.a)

    def test_new_enrollment_consumes_a_unique_held_hint_but_does_not_count_it_twice(self):
        model = roster(self.a)
        held, new = unit(.42, 0), unit(.10, 0)
        self.assertEqual(model.enroll((held, None, .8), 96000), (1, 'uncertain'))
        self.assertEqual(model.enroll((new, None, None, 26, None), 48000), (2, None))
        self.assertFalse(model.pending)
        np.testing.assert_allclose(model.centers[1], (new + held) / np.linalg.norm(new + held))
        self.assertIs(model.support[1][0], new)
        self.assertNotIn(1, model.stable)
        self.assertIs(model.centers[0], self.a)

    def test_multiple_held_hints_cannot_bias_a_new_enrollment(self):
        model = roster(self.a, self.b)
        for v in (unit(.43, .45), unit(.44, .41)):
            self.assertEqual(model.enroll((v, None, 1., 45, (v, v)), 96000),
                             (None, 'uncertain'))
        new = unit(.10, .05)
        self.assertEqual(model.enroll((new, None, None, 26, None), 48000), (3, None))
        self.assertIs(model.centers[2], new)
        self.assertEqual(len(model.pending), 2)

    def test_unsupported_edges_do_not_confirm_a_single_observation_among_rivals(self):
        model = roster(self.a, self.b)
        v, edge = unit(.55, .30), unit(.44, .15)
        self.assertEqual(model.enroll((v, None, 1., 45, (edge, edge)), 96000),
                         (None, 'uncertain'))
        self.assertIs(model.centers[0], self.a)
        self.assertFalse(model.stable)
        self.assertEqual(model.enroll((self.b, None, None), 48000), (2, None))

    def test_near_unconfirmed_voice_needs_enough_activity_to_split(self):
        model = roster(self.a, self.b, stable={1})
        v = unit(.30, .06)
        self.assertEqual(model.enroll((v, None, None, 23, None), 48000),
                         (None, 'uncertain'))
        self.assertEqual(model.enroll((v, None, None, 24, None), 48000), (3, None))
        self.assertIs(model.centers[2], v)


if __name__ == '__main__':
    unittest.main()
