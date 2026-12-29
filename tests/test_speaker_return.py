"""Speaker state tests with synthetic unit vectors only."""
import unittest
from unittest.mock import Mock

import numpy as np
from server.local_asr import Speakers


def voice(similarity, axis=1):
    vector = np.zeros(8)
    vector[0] = similarity
    vector[axis] = np.sqrt(1 - similarity ** 2)
    return vector


class ReturningVoice(unittest.TestCase):
    def setUp(self):
        self.model = Speakers.__new__(Speakers)
        self.anchor = voice(1.)
        self.model.centers = [self.anchor]
        self.model.pending = []

    def accept(self, similarity, duration=6, axis=1, quality=.8):
        return self.model.enroll((voice(similarity, axis), None, quality), int(duration * 16000))

    def test_uncertain_turn_is_not_a_new_speaker_until_corroborated(self):
        self.assertEqual(self.accept(.45), (1, 'uncertain'))
        self.assertEqual(len(self.model.centers), 1)
        self.assertIs(self.model.centers[0], self.anchor)
        self.assertEqual(self.accept(.55), (2, None))
        self.assertIs(self.model.centers[0], self.anchor)
        self.assertEqual(len(self.model.centers), 2)
        self.assertAlmostEqual(np.linalg.norm(self.model.centers[1]), 1)
        self.assertEqual(self.accept(.42), (2, None))
        self.assertFalse(self.model.pending)

    def test_uncorrelated_and_short_replies_do_not_confirm(self):
        self.accept(.43)
        self.assertEqual(self.accept(.44, axis=2), (1, 'uncertain'))
        self.assertEqual(self.accept(.46, duration=1.75), (1, 'uncertain'))
        self.assertEqual(len(self.model.centers), 1)

    def test_strong_agreement_with_established_voice_is_preserved(self):
        self.accept(.43)
        self.assertEqual(self.accept(.85), (1, None))
        self.assertEqual(len(self.model.centers), 1)

    def test_short_or_changed_turn_cannot_seed_an_identity(self):
        self.accept(.44, duration=3.5)
        self.assertFalse(self.model.pending)
        self.assertEqual(self.model.enroll((None, 'change'), 160000), (None, 'change'))
        self.assertFalse(self.model.pending)
        self.assertEqual(self.accept(.54), (1, None))

    def test_uncommitted_analysis_does_not_create_or_age_candidates(self):
        self.accept(.45)
        self.model.embedding = Mock(return_value=voice(.55))
        audio = np.full(96000, .2, dtype=np.float32)
        pending = self.model.pending
        self.model.analyze(audio)
        self.assertIs(self.model.pending, pending)
        self.assertEqual(len(self.model.centers), 1)

    def test_old_candidate_expires_and_never_carries_to_another_session(self):
        self.accept(.42)
        self.assertEqual(len(self.model.pending), 1)
        other = Speakers.__new__(Speakers)
        other.centers = [self.anchor]
        self.assertEqual(other.enroll((voice(.41), None, .8), 90000), (1, 'uncertain'))
        for _ in range(12):
            self.model.enroll((None, 'short'), 4000)
        self.assertTrue(self.model.pending)
        self.model.enroll((None, 'short'), 4000)
        self.assertFalse(self.model.pending)
        self.assertEqual(self.accept(.44), (1, 'uncertain'))

    def test_a_weak_or_missing_endpoint_cannot_promote_a_close_match(self):
        self.accept(.44, quality=.37)
        self.assertFalse(self.model.pending)
        self.accept(.43, quality=None)
        self.assertFalse(self.model.pending)
        self.accept(.45)
        self.assertEqual(self.accept(.47, quality=.31), (1, 'uncertain'))
        self.assertEqual(len(self.model.centers), 1)

    def test_endpoints_reuse_the_change_check_without_an_extra_inference(self):
        self.model.embedding = Mock(return_value=voice(.46))
        audio = np.full(96000, .1, dtype=np.float32)
        self.assertEqual(self.model.match(audio), (1, 'uncertain'))
        self.assertEqual(self.model.embedding.call_count, 3)
        self.model.embedding = Mock(return_value=voice(.57))
        self.assertEqual(self.model.match(audio), (2, None))
        self.assertEqual(self.model.embedding.call_count, 3)

    def test_no_extra_number_or_contaminated_center_at_capacity(self):
        self.model.centers.extend(voice(0, axis) for axis in range(2, 7))
        self.assertEqual(self.accept(.42), (1, 'uncertain'))
        self.assertEqual(self.accept(.55), (None, 'uncertain'))
        self.assertEqual(len(self.model.centers), 6)
        self.assertIs(self.model.centers[0], self.anchor)

    def test_different_ends_search_inward_but_never_cross_midpoint(self):
        voice_a = np.full(40000, .1, dtype=np.float32)
        voice_b = np.full(40000, .2, dtype=np.float32)
        lead = np.zeros(32000, dtype=np.float32)
        self.model.embedding = Mock(side_effect=[voice(.15), voice(.04, 2)])
        self.assertTrue(self.model.different_ends(np.concatenate([lead, voice_a, voice_b, lead])))
        left, right = [args.args[0] for args in self.model.embedding.call_args_list]
        self.assertEqual(len(left), 38400)
        self.assertEqual(len(right), 38400)
        self.assertFalse(np.any(left > .15))
        self.assertFalse(np.any((right > 0) & (right < .15)))
        self.model.embedding.reset_mock()
        self.assertFalse(self.model.different_ends(np.concatenate([lead, lead, voice_a, lead])))
        self.model.embedding.assert_not_called()

    def test_two_marginal_endpoint_matches_do_not_create_a_person(self):
        self.assertEqual(self.accept(.45, quality=.43), (1, 'uncertain'))
        self.assertEqual(self.accept(.53, quality=.44), (1, 'uncertain'))
        self.assertEqual(len(self.model.centers), 1)
        self.assertIs(self.model.centers[0], self.anchor)

    def test_history_never_outlives_the_voice_worker(self):
        for _ in range(24):
            self.accept(.44, quality=.41)
        self.assertLessEqual(len(self.model.pending), 13)
        self.assertEqual(self.accept(.55, quality=.8), (2, None))
        self.assertFalse(self.model.pending)
