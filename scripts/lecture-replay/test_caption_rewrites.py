"""Offline unit tests for verify-caption-rewrites.py."""
import runpy
import unittest
from pathlib import Path

AUDIT = runpy.run_path(str(Path(__file__).with_name("verify-caption-rewrites.py")))["audit"]
SIDES = ("presenter", "audience")
GOOD = "已经拿到砍伐许可"
BAD = "已经拿到砍发许可"


def recording(captions, turns=None, word="伐"):
    packets, samples = [], []
    for i, caption in enumerate(captions):
        ms = 1200 + 1400 * i
        turn = turns[i] if turns else "this-utterance"
        packets.append({"ms": ms - 30, "item": {"id": turn, "partial": caption}})
        samples.append({"time": ms / 1000, **{
            side: {"caption": caption, "captionPhase": "visible"} for side in SIDES}})
    text = captions[0]
    unit = {"reference": word, "offset": text.index(word), "context": text, "id": "reference-turn",
            "endMs": 900, **{side: {"firstMs": 1200, "sampleIndex": 0, "visibleExcerpt": text}
                             for side in SIDES}}
    run = dict(hash="test", start=0, duration=20, packets=packets, samples=samples)
    delay = dict(audioHash="test", samples=len(samples), clipStartMs=0, clipEndMs=20000,
                 input="lecture-listen.json", equivalentRiverSpelling=False, units=[unit])
    return run, delay


class CaptionRewriteTests(unittest.TestCase):
    def test_two_reversals_and_independent_windows(self):
        run, delay = recording([GOOD, BAD, GOOD, BAD, GOOD])
        for row in run["samples"]:
            row["audience"]["caption"] = GOOD
        report = AUDIT(run, delay)
        host = report["presenter"]
        self.assertEqual((host["confirmedGroups"], host["confirmedCycles"]), (1, 2))
        self.assertEqual(report["audience"]["confirmedGroups"], 0)
        self.assertEqual(report["distinctReferenceGroups"], 1)
        item = host["items"][0]
        self.assertEqual(item["firstDelayMs"], 300)
        for cycle, indices in zip(item["cycles"], [(0, 1, 2), (2, 3, 4)]):
            for key, idx in zip(("before", "wrong", "recovered"), indices):
                event = cycle[key]
                self.assertEqual((event["sampleIndex"], event["packetIndex"]), (idx, idx))
                self.assertEqual(event["shown"], event["caption"][event["visibleOffset"]])
            self.assertEqual(cycle["recoveredDelayMs"], 300 + 1400 * indices[2])

    def test_rollover_repeat_and_new_turn_do_not_prove_rewrites(self):
        cases = [
            ([GOOD, "许可已经到期", BAD, GOOD], None),
            ([GOOD, "到砍发许可", GOOD], None),  # left flank out of view
            ([GOOD, GOOD + BAD, GOOD], None),  # repetition at a different offset
            ([GOOD, BAD, GOOD], ["first", "second", "first"]),
            ([GOOD, BAD], None),  # no observed recovery
        ]
        for captions, turns in cases:
            with self.subTest(captions=captions, turns=turns):
                run, delay = recording(captions, turns)
                self.assertEqual(AUDIT(run, delay)["distinctReferenceGroups"], 0)

    def test_competing_packet_ids_or_invisible_state_are_excluded(self):
        run, delay = recording([GOOD, BAD, GOOD])
        run["packets"].insert(0, {"ms": 1160, "item": {"id": "other", "partial": GOOD + GOOD}})
        self.assertEqual(AUDIT(run, delay)["presenter"]["confirmedGroups"], 0)
        run, delay = recording([GOOD, BAD, GOOD])
        run["samples"][1]["presenter"]["captionPhase"] = "transparent"
        result = AUDIT(run, delay)
        self.assertEqual(result["presenter"]["confirmedGroups"], 0)
        self.assertEqual(result["audience"]["confirmedGroups"], 1)

    def test_visible_suffix_moving_to_repeated_phrase_is_excluded(self):
        run, delay = recording([GOOD, BAD, GOOD])
        run["packets"][1]["item"]["partial"] = GOOD + BAD
        self.assertEqual(AUDIT(run, delay)["distinctReferenceGroups"], 0)

    def test_final_then_reused_id_is_a_different_utterance(self):
        run, delay = recording([GOOD, BAD, GOOD])
        run["packets"][1]["item"]["final"] = run["packets"][1]["item"].pop("partial")
        self.assertEqual(AUDIT(run, delay)["distinctReferenceGroups"], 0)

    def test_equivalent_river_spelling_and_mismatched_inputs(self):
        same = "我们沿着河涌前进"
        run, delay = recording([same, same.replace("涌", "冲"), same], word="涌")
        delay["equivalentRiverSpelling"] = True
        self.assertEqual(AUDIT(run, delay)["distinctReferenceGroups"], 0)
        delay["audioHash"] = "different-recording"
        with self.assertRaises(ValueError):
            AUDIT(run, delay)


if __name__ == "__main__":
    unittest.main()
