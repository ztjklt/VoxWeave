"""Synthetic caption revisions and scrolling. No recordings or models are loaded."""
from pathlib import Path
import runpy
import unittest


audit = runpy.run_path(str(Path(__file__).with_name("caption-stability.py")))
SIDE = "audience"


def inspect(lines, *, reference="此前他们明确答应今后补种本地红树保护河岸",
            word="补种", occurrence=0, first_sample=0, last_sample=30000, packets=()):
    ref = list(reference)
    at = -1
    for _ in range(occurrence + 1):
        at = reference.index(word, at + 1)
    row = {"startMs": 1000, "endMs": 1250, "span": (at, at + len(word))}
    changes = [(ms, {"time": ms/1000, SIDE: {"caption": text}}, list(text)) for ms, text in lines]
    return audit["keyword_report"](row, changes, SIDE, ref, [(0, 12000, 0, len(ref))],
                                   False, 0, first_sample, last_sample, packets)


class StabilityTests(unittest.TestCase):
    def test_final_and_new_turn_confirm_unaligned_next_caption(self):
        old, new = "明确答应今后补种", "我们觉得"
        make = audit["Packet"]
        packets = [make(1650, "a", old, False), make(1980, "a", old+"红树", True),
                   make(2450, "b", new, False)]
        def check(history):
            return inspect([(1700, old), (2500, new), (2900, "")], packets=history)
        self.assertEqual(check(packets)["stableMs"], 1700)
        evidence = check(packets)["transitionEvidence"][0]
        self.assertEqual((evidence["previousId"], evidence["nextId"], evidence["finalPacketMs"]), ("a","b",1980))
        for changed in [packets[::2],
                        [packets[0], make(1980, "a", old[:-1]+"充", True), packets[2]],
                        [*packets[:2], make(2450, "a", new, False)],
                        [*packets, make(2470, "c", new, False)],
                        [*packets[:2], make(8500, "b", new, False)]]:
            with self.subTest(history=changed):
                self.assertIsNone(check(changed)["stableMs"])
        rewritten = "明确答应今后改造"
        repeat = inspect([(1700, old), (2500, rewritten), (2900, "")],
                         packets=[*packets[:2], make(2450, "b", rewritten, False)])
        self.assertIsNone(repeat["stableMs"])

    def test_same_turn_scrolled_suffix_requires_retained_original(self):
        old, suffix = "他们明确答应今后补种本地红树", "本地红树保护河岸"
        make = audit["Packet"]
        def run(next_packet):
            return inspect([(1600, old), (2200, suffix), (2900, "")],
                           packets=[make(1580, "a", old, False), make(2190, "a", next_packet, False)])
        rolled = run(old + "保护河岸")
        self.assertEqual(rolled["transitionEvidence"][0]["reason"], "visibleSuffixPastKeyword")
        self.assertEqual(rolled["stableMs"], 1600)
        self.assertIsNone(run(suffix)["stableMs"])

    def test_same_position_keeps_word_but_does_not_hide_wrong_reading(self):
        old, revised = "有五条河涌基本给填", "有五条河涌基本的填埋"
        make = audit["Packet"]
        args = dict(word="填", reference=old+"埋上面有红树")
        packets = [make(1600,"a",old,False), make(1780,"a",revised,False)]
        lines = [(1620,old), (1800,revised), (2100,"")]
        kept = inspect(lines, packets=packets, **args)
        self.assertEqual(kept["stableMs"], 1620)
        self.assertEqual(kept["transitionEvidence"][0]["reason"], "sameTurnSamePosition")
        contrary = [packets[0], make(1700,"a",old[:-1]+"停",False), packets[1]]
        self.assertIsNone(inspect(lines, packets=contrary, **args)["stableMs"])
        wrong = old[:-1]+"停"
        result = inspect([(1620,old),(1800,wrong),(2100,"")],
                         packets=[packets[0],make(1780,"a",wrong,False)], **args)
        self.assertTrue(result["regressedAfterMatch"])
        self.assertIsNone(result["stableMs"])

    def test_repeated_regression_and_final_repair(self):
        stem = "他们明确答应今后"
        result = inspect([(1800, stem+"补充"), (2500, stem+"补种"),
                          (3200, stem+"补充本地红树"), (4100, stem+"补种本地红树"),
                          (4800, "本地红树保护河岸")])
        self.assertEqual((result["firstMs"], result["stableMs"]), (2500, 4100))
        self.assertEqual(result["stableDelayMs"], 2850)
        self.assertTrue(result["regressedAfterMatch"])
        self.assertEqual(result["variants"], [{"atMs": 1800, "shown": "补充"},
                                              {"atMs": 3200, "shown": "补充"}])

    def test_roll_and_blank_are_not_corrections(self):
        result = inspect([(1600, "他们明确答应今后补种本地红树保护河岸"),
                          (2300, "本地红树保护河岸"), (2800, "")])
        self.assertFalse(result["observedVariant"])
        self.assertFalse(result["regressedAfterMatch"])
        self.assertEqual(result["stableMs"], 1600)
        self.assertEqual(result["transitionEvidence"][0]["reason"], "sampledDownstreamSuffix")

    def test_reference_order_alone_cannot_prove_a_new_turn(self):
        lines = [(1600, "他们明确答应今后补种"), (2300, "本地红树保护河岸"), (2800, "")]
        self.assertIsNone(inspect(lines)["stableMs"])
        # Both a clipped old packet and a conflicting rewrite explain the
        # exact same suffix. Sample-only matching must not override that.
        make = audit["Packet"]
        old = "他们明确答应今后补种本地红树保护河岸"
        suffix = "本地红树保护河岸"
        conflict = inspect([(1600, old), (2300, suffix), (2800, "")], packets=[
            make(1580, "a", old, False), make(2280, "a", suffix, False)])
        self.assertIsNone(conflict["stableMs"])

    def test_repeated_spelling_needs_its_own_context(self):
        result = inspect([(1400, "他们明确承诺河道保留"), (1900, "")],
                         reference="他们明确承诺河道保留以后两岸红树也会保留",
                         word="保留", occurrence=1)
        self.assertTrue(result["unmatched"])
        self.assertIsNone(result["stableMs"])

    def test_unresolved_replacement_and_ambiguous_rewrite(self):
        stem = "他们明确答应今后"
        for text, detected in [(stem+"补充本地红树", True), ("无法定位的改写", False)]:
            with self.subTest(text=text):
                result = inspect([(1700, stem+"补种"), (2100, text), (2900, "")])
                self.assertEqual(result["regressedAfterMatch"], detected)
                self.assertFalse(result["unmatched"])
                self.assertIsNone(result["stableMs"])
                self.assertEqual(result["status"], "noConfirmedReturn")

    def test_early_observation_and_truncated_followup(self):
        lines = [(1200, "明确答应今后补种"), (2000, "")]
        self.assertEqual(inspect(lines)["status"], "earlyOnly")
        result = inspect([(1300, "明确答应今后补种"), (1800, "")], last_sample=5000)
        self.assertEqual(result["firstDelayMs"], 50)
        self.assertIsNone(result["stableMs"])
        self.assertFalse(result["completeWindow"])

    def test_longest_unpaired_stops_at_hit_turn_and_skipped_offset(self):
        def unit(turn, offset, start, end):
            return {"id": turn, "offset": offset, "startMs": start, "endMs": end, "reference": "字"}
        rows = [unit("a", 0, 0, 120), unit("a", 1, 160, 460), unit("a", 2, 460, 500),
                unit("a", 3, 510, 800), unit("a", 5, 810, 1190), unit("b", 0, 1200, 1500)]
        result = audit["unit_coverage"](rows, [False, False, True, False, False, False])
        self.assertEqual(result["unpaired"], 5)
        self.assertEqual(result["longestUnpaired"], {"turn": "a", "fromMs": 0, "toMs": 460,
                         "groups": 2, "alignedSpeechMs": 420, "reference": "字字"})
        self.assertIsNone(audit["unit_coverage"](rows, [True] * 6)["longestUnpaired"])


if __name__ == "__main__":
    unittest.main()
