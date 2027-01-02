"""Synthetic unit vectors only. No recording, model, clock, IDs or text."""
import unittest
from math import sqrt

import numpy as np

from server.local_asr import Speakers


class SplitReview(unittest.TestCase):
    def setUp(self):
        self.a, self.b, self.c, self.d, self.e = np.eye(5)
        self.m = Speakers.__new__(Speakers)
        self.m.centers = []
        self.m.pending = []
        for vector, number in ((self.a, 1), (self.b, 2), (self.b, 2)):
            self.assertEqual(self.turn(vector), (number, None))
        self.assertEqual(self.m.stable, {1})
        self.v = .32*self.a + .55*self.c + sqrt(1 - .32**2 - .55**2)*self.d

    def turn(self, v, blocks=30, active=26):
        return self.m.enroll((v, None, None, active, None), blocks * 1600)

    def endpoints(self, v, edges):
        q = float(edges[0] @ edges[1])
        return self.m.enroll((v, None, q, 42, edges), 96000)

    def withheld(self):
        # The whole turn favors a singleton but neither edge confirms it.
        v = .55*self.a + .30*self.b + sqrt(1 - .55**2 - .30**2)*self.c
        end = .44*self.a + sqrt(1 - .44**2)*self.c
        self.assertEqual(self.endpoints(v, (end, end)), (None, 'uncertain'))
        self.assertEqual(len(self.m.pending), 1)
        return v

    def weak(self):
        v = .44*self.a + sqrt(1 - .44**2)*self.c
        mid = .40*self.a + .75*self.c
        side = sqrt(1 - .40**2 - .75**2)*self.e
        self.assertEqual(self.endpoints(v, (mid+side, mid-side)), (1, 'uncertain'))

    def repeated(self):
        self.weak()
        reply = .45*self.a + sqrt(1 - .45**2)*self.c
        self.assertEqual(self.turn(reply), (1, 'uncertain'))
        return reply

    def expire_first_only(self):
        for _ in range(11):
            self.m.enroll((None, 'short'), 4000)

    def test_optimistic_update_can_only_block_a_fragile_split(self):
        alternative = .8*self.a + .2*self.withheld()
        self.assertLess(self.v @ self.a, self.m.POSSIBLE)
        self.assertGreater(self.v @ alternative / np.linalg.norm(alternative), self.m.POSSIBLE)
        old_support = dict(self.m.support)
        self.assertEqual(self.turn(self.v), (None, 'uncertain'))
        self.assertIs(self.m.centers[0], self.a)
        self.assertEqual(len(self.m.centers), 2)
        self.assertEqual(self.m.stable, {1})
        self.assertEqual(set(self.m.support), set(old_support))
        for key in old_support:
            self.assertIs(self.m.support[key], old_support[key])
        self.assertEqual(self.turn(self.a), (1, None))

    def test_one_weak_observation_cannot_veto_an_independent_voice(self):
        self.weak()
        self.assertEqual(self.turn(self.v), (3, None))
        self.assertIs(self.m.centers[2], self.v)

    def test_repeated_cross_support_can_prevent_a_delayed_split(self):
        self.repeated()
        self.expire_first_only()
        self.assertEqual(self.turn(self.v), (None, 'uncertain'))
        self.assertEqual(len(self.m.pending), 1)
        self.assertIsNone(self.m.pending[0][3])
        self.assertEqual(self.turn(self.v), (3, None))
        self.assertFalse(self.m.pending)

    def test_a_veto_only_reply_is_neither_a_seed_nor_an_identity(self):
        reply = self.repeated()
        self.expire_first_only()
        # The original long observation expires before this turn. The
        # surviving reply alone cannot promote it to a new speaker.
        self.assertEqual(self.m.enroll((reply, None, .8), 96000), (1, 'uncertain'))
        self.assertEqual(len(self.m.centers), 2)
        self.assertNotIn(0, self.m.stable)

    def test_veto_evidence_cannot_extend_its_own_lifetime(self):
        reply = self.repeated()
        self.expire_first_only()
        self.assertEqual(self.turn(reply), (1, 'uncertain'))
        self.assertEqual(self.turn(self.v), (3, None))
        self.assertFalse(self.m.pending)

    def test_decisive_independent_separation_still_opens_a_new_number(self):
        previous = self.withheld()
        distinct = .32*self.a + sqrt(1 - .32**2)*self.c
        self.assertEqual(self.turn(distinct), (3, None))
        seed = previous + distinct
        np.testing.assert_allclose(self.m.centers[2], seed / np.linalg.norm(seed))
        self.assertIs(self.m.support[2][0], distinct)
        self.assertFalse(self.m.pending)

    def test_weak_unrelated_or_brief_reply_does_not_create_a_veto(self):
        self.weak()
        self.assertEqual(self.turn(.45*self.a + sqrt(1 - .45**2)*self.e), (1, 'uncertain'))
        self.assertEqual(self.turn(.45*self.a + sqrt(1 - .45**2)*self.c, 12, 10),
                         (None, 'uncertain'))
        self.assertEqual(len(self.m.pending), 1)
        self.assertEqual(self.turn(self.v), (3, None))

    def test_counterfactual_that_stays_outside_cannot_block_a_new_voice(self):
        h = self.withheld()
        v = .26*self.a + .53*self.c + sqrt(1 - .26**2 - .53**2)*self.d
        self.assertGreater(h @ v, self.m.MATCH)
        alt = .8*self.a + .2*h
        self.assertLess(v @ alt / np.linalg.norm(alt), self.m.POSSIBLE)
        self.assertEqual(self.turn(v), (3, None))

    def test_an_established_center_no_longer_needs_split_protection(self):
        self.repeated()
        self.assertEqual(self.turn(self.a), (1, None))
        self.assertEqual(self.turn(self.v), (3, None))
        self.assertIs(self.m.centers[2], self.v)

    def test_no_chaining_or_unbounded_storage_under_repeated_uncertainty(self):
        self.weak()
        for _ in range(30):
            reply = .45*self.a + sqrt(1 - .45**2)*self.c
            self.assertEqual(self.turn(reply), (1, 'uncertain'))
            self.assertLessEqual(len(self.m.pending), 13)
        self.assertFalse(self.m.pending)
        self.assertEqual(self.turn(self.v), (3, None))

    def blended_seed(self):
        m = Speakers.__new__(Speakers)
        m.centers = []
        self.m = m
        self.assertEqual(self.turn(self.b), (1, None))
        self.assertEqual(self.turn(self.b), (1, None))
        # New A has one actual observation. Its initial center also
        # contains an older, withheld turn from before A was known.
        hint = .40*self.b + .60*self.a + sqrt(.48)*self.c
        self.assertEqual(self.endpoints(hint, (hint, hint)), (1, 'uncertain'))
        self.assertEqual(self.turn(self.a), (2, None))
        self.assertIs(m.support[1][1], self.a)
        self.assertIsNot(m.centers[1], self.a)
        other = .54*self.a + .28*self.b + sqrt(.63)*self.d
        edge = .45*self.a + sqrt(1 - .45**2)*self.d
        self.assertEqual(self.endpoints(other, (edge, edge)), (None, 'uncertain'))
        return other

    def test_an_earlier_tentative_seed_cannot_supply_the_missing_vote(self):
        h = self.blended_seed()
        x = .24*self.a + .30*self.c + .55*self.d + sqrt(1 - .24**2 - .30**2 - .55**2)*self.e
        combined = .8*self.m.centers[1] + .2*h
        actual = .8*self.a + .2*h
        self.assertGreater(x @ combined / np.linalg.norm(combined), self.m.POSSIBLE)
        self.assertLess(x @ actual / np.linalg.norm(actual), self.m.POSSIBLE)
        self.assertEqual(self.turn(x), (3, None))
        self.assertIs(self.m.centers[2], x)

    def test_a_blended_seed_cannot_erase_an_independently_supported_veto(self):
        h = self.blended_seed()
        x = .32*self.a + .12*self.c + .55*self.d + sqrt(1 - .32**2 - .12**2 - .55**2)*self.e
        combined = .8*self.m.centers[1] + .2*h
        actual = .8*self.a + .2*h
        self.assertGreater(x @ combined / np.linalg.norm(combined), self.m.POSSIBLE)
        self.assertGreater(x @ actual / np.linalg.norm(actual), self.m.POSSIBLE)
        self.assertEqual(self.turn(x), (None, 'uncertain'))
        self.assertIs(self.m.support[1][1], self.a)
        self.assertEqual(len(self.m.centers), 2)

    def test_a_veto_only_reply_cannot_block_a_different_center(self):
        self.repeated()
        self.m.stable.clear()
        # The proposed voice is closest to B. The related observation
        # was held against A, so it cannot veto a new number here.
        unrelated = .32*self.b + .68*self.c + sqrt(1 - .32**2 - .68**2)*self.d
        self.assertEqual(self.turn(unrelated), (3, None))
        self.assertIs(self.m.centers[2], unrelated)

    def test_ambiguous_rank_cannot_create_a_chain_of_short_hints(self):
        tied = .44*self.a + .44*self.b + sqrt(1 - 2*.44**2)*self.c
        self.assertEqual(self.endpoints(tied, (tied, tied)), (None, 'uncertain'))
        self.assertEqual(self.turn(.45*self.a + sqrt(1 - .45**2)*self.c), (1, 'uncertain'))
        self.assertEqual(len(self.m.pending), 1)
        self.assertIsNone(self.m.pending[0][1])
