"""Join word timings to the first browser frame that contains the matching visible text.

Run from the project root after align-live-captions.py and capture.mjs.
Only timing and counts are exported. The media clock, not the system clock, is
used for audio positions. Neither the transcript pane nor hidden text counts.
"""

import csv
import json
import os
import runpy
import sys
from bisect import bisect
from collections import defaultdict
from pathlib import Path

alignment = runpy.run_path("scripts/align-live-captions.py")
norm, stats = alignment["norm"], alignment["stats"]
root = Path(os.getenv("ZHIYU_REPLAY_ROOT", "output/原声随讲复测"))
folder = root / (sys.argv[1] if len(sys.argv) > 1 else "复录")
complete = (folder / "run.json").exists()
if complete:
    run = json.loads((folder / "run.json").read_text())
    assert not run["errors"] and run["hash"] == alignment["META"]["hash"]
    clip = folder / "clip.json"
    spoken_until = json.loads(clip.read_text())["spokenUntil"] if clip.exists() else run.get("spokenUntil", run["finish"])
    assert run["from"] < spoken_until <= run["finish"]
    host, screen = [json.loads((folder / (s + ".json")).read_text()) for s in ("host", "screen")]
else:
    host, screen = json.loads((folder / "checkpoint.json").read_text())

wall, media = zip(*host["clock"])


def position(t):
    i = min(len(wall) - 1, max(1, bisect(wall, t)))
    frac = (t - wall[i - 1]) / (wall[i] - wall[i - 1])
    return media[i - 1] + frac * (media[i] - media[i - 1])


events = defaultdict(list)
for row in alignment["stream"]:
    e = row["event"]
    if e.get("partial") or e.get("final"):
        events[row["at"], bool(e.get("final"))].append(e)
targets = {r["event"]["id"]: norm(r["event"]["final"]) for r in alignment["finals"]}
visible = {"host": defaultdict(list), "screen": defaultdict(list)}
for a, b in zip(host["changes"], screen["changes"], strict=complete):
    assert (a["serial"], a["n"], a["final"]) == (b["serial"], b["n"], b["final"])
    # A clip first hydrates the preceding history without dispatching it
    # on the media clock. Those rows are not part of the measured replay.
    if a.get("at") is None:
        continue
    event, = events[a["at"], a["final"]]
    text = norm(event.get("partial") or event["final"])
    if event["id"] not in targets:
        continue
    target = targets[event["id"]]
    mapping = alignment["correspondence"](text, target)
    for side, line in (("host", a), ("screen", b)):
        if not line.get("paint"):
            continue
        segment = norm(line["visible"])
        # This talk's explicit, length-preserving spelling correction.
        # Only apply it to the expected UI text. The timing and the raw
        # recognizer-to-reference mapping are left unchanged.
        displayed = text
        if complete and run.get("lectureTerms") in ("河涌=河冲", "河涌=河冲/合冲"):
            displayed = displayed.replace("河冲", "河涌")
            if "/合冲" in run["lectureTerms"]:
                displayed = displayed.replace("合冲", "河涌")
        start = displayed.rfind(segment)
        assert start >= 0, (side, a["at"])
        visible[side][event["id"]].append(
            (round(position(line["paint"])), start, start + len(segment), mapping)
        )


def first(side, row):
    i, size = row["offset"], row["length"]
    for t, left, right, matches in visible[side][row["id"]]:
        x = matches[i]
        if x is not None and left <= x and x + size <= right:
            if all(matches[i + k] == x + k for k in range(1, size)):
                return t - row["end"]
    return None


with (alignment["OUT"] / "timings.csv").open() as f:
    units = []
    for r in csv.DictReader(f):
        for key in ("start", "end", "offset", "length", "firstFromEnd"):
            r[key] = int(r[key])
        if not complete and r["end"] > media[-1] - 5000:
            continue
        if complete and not (run["from"] * 1000 <= r["end"] < spoken_until * 1000):
            continue
        if 0 < r["end"] - r["start"] <= 1200:
            units.append(r)

main = [r for r in units if 13 <= int(r["id"].split("-")[-1]) <= 68]
if not main:
    sys.exit("等待正文进入回放")
report = {"complete": complete, "main": len(main), "asr": stats([r["firstFromEnd"] for r in main])}
for side, samples in (("host", host), ("screen", screen)):
    painted = [
        (src, dst)
        for src, dst in zip(host["changes"], samples["changes"])
        if src.get("at") is not None and dst.get("paint")
    ]
    report[side] = {
        "received": sum(src.get("at") is not None for src in host["changes"]),
        "painted": len(painted),
        "onSpareLine": sum(1 for _, row in painted if row.get("carry")),
        "eventToFrameMs": stats([round(position(d["paint"]) - s["at"]) for s, d in painted]),
        "channelToFrameMs": stats([round(d["paint"] - d["start"]) for _, d in painted]),
        "visibleFrames": samples["shown"],
        "overlaps": samples["overlaps"],
        "clips": samples["clips"],
        "firstCollisionTimes": [round(position(v[0])) for v in samples["bad"][:3]],
    }
    for key, rows in (("talk", main), ("all", units)):
        hits = [first(side, u) for u in rows]
        report[side][key] = {
            "eligible": len(rows),
            "missing": hits.count(None),
            **stats([lag for lag in hits if lag is not None]),
        }
if complete:
    (folder / "指标.json").write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
print(json.dumps(report, ensure_ascii=False))
