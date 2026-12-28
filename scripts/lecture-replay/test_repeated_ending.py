"""Small offline fixtures for the closing-reprise screen audit."""
import runpy
import unittest
from pathlib import Path

audit_module = runpy.run_path(str(Path(__file__).with_name("repeated-ending.py")))
LEFT, RIGHT = audit_module["LEFT"], audit_module["RIGHT"]
audit = audit_module["audit"]
SIDES = ("presenter", "audience")


def fixture():
    quote = ["有人说", "就是", "大家一起", "保留", "河岸"]
    turns = [("opening", ["另外"] + quote, 0),
             ("ending", [LEFT] + quote + [RIGHT], 10000)]
    units = []
    for turn, words, base in turns:
        full = "".join(words)
        off = 0
        for word in words:
            stop = off + len(word)
            # Include a strict match in the quote: it must never be re-credited.
            status = "ambiguousContext" if word in quote and word != "大家一起" else "matched"
            units.append(dict(id=turn, offset=off, reference=word,
                              context=full[max(0, off - 7):stop + 7],
                              startMs=base + off * 10, endMs=base + stop * 10,
                              **{side: {"status": status} for side in SIDES}))
            off = stop
    # Same phrase in the opening, different sentence IDs. Packet IDs have
    # no numerical relationship to their position in the recording.
    events = [(0.9, "opening-packet", "".join(quote)), (10.9, "z", LEFT + "有人说大家一起"),
              (12.9, "a", "保留河岸"), (14.9, "q", RIGHT)]
    packets = [dict(ms=round(t * 1000), item={"id": key, "final": caption})
               for t, key, caption in events]
    samples = [dict(time=t + 0.1, **{side: {"caption": cap} for side in SIDES})
               for t, _, cap in events]
    run = dict(start=0, duration=16, hash="fixture", packets=packets, samples=samples)
    delay = dict(input="lecture-listen.json", audioHash="fixture", clipStartMs=0, clipEndMs=16000,
                 observedFromMs=1000, observedThroughMs=15000,
                 samples=len(samples), units=units)
    return run, delay


def confirmed(side):
    return [item["word"] for item in side["confirmed"]]


class ClosingRepriseTests(unittest.TestCase):
    def test_independent_screens_and_visible_offsets(self):
        run, delay = fixture()
        run["samples"][2]["audience"]["caption"] = ""
        report = audit(run, delay)
        self.assertEqual(confirmed(report["presenter"]), ["有人说", "保留", "河岸"])
        self.assertEqual(confirmed(report["audience"]), ["有人说"])
        for side in SIDES:
            for word in report[side]["confirmed"]:
                screen = report[side]["screens"][word["sampleIndex"]]
                actual = run["samples"][word["sampleIndex"]][side]["caption"]
                offset = word["visibleOffset"]
                self.assertEqual(actual[offset:offset + len(word["word"])], word["word"])
                self.assertEqual(run["packets"][screen["packetIndex"]]["item"]["id"], screen["packetId"])

    def test_conflicting_sentence_id_and_absent_anchor(self):
        run, delay = fixture()
        run["packets"].insert(3, dict(ms=13030, item={"id": "different-id", "partial": "保留河岸"}))
        run["samples"][3]["audience"]["caption"] = ""
        report = audit(run, delay)
        self.assertEqual(confirmed(report["presenter"]), ["有人说"])
        self.assertEqual(confirmed(report["audience"]), [])
        self.assertIn("abstention", report["audience"])

    def test_time_alone_and_uncertain_alignment(self):
        run, delay = fixture()
        run["samples"][2]["presenter"]["caption"] = "河岸尚在"
        self.assertEqual(confirmed(audit(run, delay)["presenter"]), ["有人说"])
        positions = audit_module["positions"]
        self.assertEqual(positions("甲甲", "甲甲甲"), [None, None])
        self.assertEqual(positions("甲乙丁", "甲乙丙丁"), [0, 1, 3])
        self.assertIsNone(positions("甲戊", "甲乙丁"))


if __name__ == "__main__":
    unittest.main()
