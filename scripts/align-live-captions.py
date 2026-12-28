"""Offline only. Run .venv/bin/python scripts/align-live-captions.py from repository root."""

import base64
import hashlib
import itertools
import json
import os
import re
import subprocess
import sys
from math import ceil
from pathlib import Path
from statistics import median

os.environ["HF_HUB_OFFLINE"] = "1"

ROOT = Path("output/观众探索验证")
SRC = ROOT / "证据与多核心原声" / "原声"
META = json.loads((SRC / "input.json").read_text())
SOL = json.loads((ROOT / "混合模型试跑" / "sol" / "input.json").read_text())
ARCHIVE = Path("previews/证据与多核心实录/可交互画布.html")
OUT = Path("output/城市规划字幕对齐")
OUT.mkdir(exist_ok=True)


def digest(raw):
    return hashlib.sha256(raw).hexdigest()


events = (SRC / "events.ndjson").read_bytes()
stream = [json.loads(line) for line in events.splitlines()]
finals = [x for x in stream if x["event"].get("final")]
assert len(finals) == META["finals"] == 68 and META["finished"] and SOL["hash"] == META["hash"]
assert all(a["at"] <= b["at"] for a, b in itertools.pairwise(stream))


def align():
    import ctranslate2
    import faster_whisper
    import numpy as np
    from faster_whisper import WhisperModel
    from faster_whisper.audio import pad_or_trim
    from faster_whisper.tokenizer import Tokenizer

    raw = base64.b64decode(
        re.search(rb'src="data:audio/mpeg;base64,([a-zA-Z0-9+/=]+)"', ARCHIVE.read_bytes())[1]
    )
    assert digest(raw) == META["hash"]
    pcm = subprocess.check_output(
        ["ffmpeg", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"],
        input=raw,
    )
    audio = np.frombuffer(pcm, dtype="<f4")
    assert abs(len(audio) / 16000 - META["duration"]) < 0.1
    model_dir = next(
        (
            Path.home()
            / ".cache/huggingface/hub/models--mobiuslabsgmbh--faster-whisper-large-v3-turbo/snapshots"
        ).iterdir()
    )
    device = os.environ.get("FORMA_ASR_DEVICE", "mps" if sys.platform == "darwin" else "cpu")
    model = WhisperModel(
        str(model_dir),
        device=device,
        compute_type="float16" if device == "mps" else "int8",
        cpu_threads=6,
        local_files_only=True,
    )
    tok = Tokenizer(model.hf_tokenizer, model.model.is_multilingual, task="transcribe", language="zh")
    rows = []
    for i, r in enumerate(finals):
        e = r["event"]
        pad = min(0.12, (29.98 - e["to"] + e["at"]) / 2)
        a = max(0, round((e["at"] - pad) * 16000))
        b = round((e["to"] + pad) * 16000)
        spec = model.feature_extractor(audio[a:b])
        encoded = model.encode(pad_or_trim(spec))
        result = model.find_alignment(tok, [tok.encode(e["final"])], encoded, spec.shape[-1])[0]
        assert "".join(x["word"] for x in result) == e["final"]
        units = [
            [
                len(x["word"]),
                round(a / 16 + x["start"] * 1000),
                round(a / 16 + x["end"] * 1000),
                round(float(x["probability"]), 4),
            ]
            for x in result
        ]
        rows.append({"id": e["id"], "units": units})
        if i % 6 == 0:
            print("aligned", i + 1, e["id"], len(units), units[:2], flush=True)
    return {
        "audioHash": META["hash"],
        "eventHash": digest(events),
        "model": "faster-whisper-large-v3-turbo",
        "snapshot": model_dir.name,
        "fasterWhisper": faster_whisper.__version__,
        "ctranslate2": ctranslate2.__version__,
        "device": device,
        "rows": rows,
    }


cache = OUT / "alignment.json"


# For each partial, align to a prefix of its own final. A full Levenshtein
# matrix lets us distinguish an insertion from an unrelated later repetition.
# Whitespace, punctuation and case changes don't count as text corrections.
def norm(s):
    return "".join(ch.lower() for ch in s if ch.isalnum())


def correspondence(text, target):
    n, m = len(text), len(target)
    costs = [list(range(m + 1))]
    for i, ch in enumerate(text):
        row = [i + 1]
        above = costs[-1]
        for j, ref in enumerate(target):
            row.append(min(above[j] + (ch != ref), row[-1] + 1, above[j + 1] + 1))
        costs.append(row)
    i = n
    j = min(range(m + 1), key=lambda k: (costs[-1][k], abs(k - n)))
    mapped = [None] * m
    while i and j:
        eq = text[i - 1] == target[j - 1]
        if costs[i][j] == costs[i - 1][j - 1] + (not eq):
            i -= 1
            j -= 1
            if eq:
                mapped[j] = i
        elif costs[i][j] == costs[i - 1][j] + 1:
            i -= 1
        else:
            j -= 1
    return mapped


def arrivals(seq, a, b):
    # A match must include every character, contiguously. Stable means it also
    # survives every subsequent partial through the final text of that turn.
    hits = [
        idx
        for idx, (_, mapping) in enumerate(seq)
        if mapping[a] is not None and all(mapping[k] == mapping[a] + k - a for k in range(a + 1, b))
    ]
    assert hits and hits[-1] == len(seq) - 1
    stable = hits[-1]
    for idx in reversed(hits[:-1]):
        if idx != stable - 1:
            break
        stable = idx
    return seq[hits[0]][0], seq[stable][0], stable < len(seq) - 1


def stats(vals):
    values = sorted(vals)

    def q(p):
        # nearest rank, retain all negative estimates
        return values[max(0, ceil(len(values) * p) - 1)]

    return {
        "n": len(values),
        "min": values[0],
        "p10": q(0.1),
        "median": median(values),
        "p90": q(0.9),
        "p95": q(0.95),
        "max": values[-1],
        "negative": sum(x < 0 for x in values),
        "within1s": sum(x <= 1000 for x in values),
        "over2s": sum(x > 2000 for x in values),
    }


def describe(sample):
    return {
        **{k: stats([u[k] for u in sample]) for k in ("firstFromStart", "firstFromEnd", "stableFromEnd")},
        "stableBeforeFinal": sum(u["beforeFinal"] for u in sample),
        "revised": sum(u["first"] != u["stable"] for u in sample),
    }


def analyze():
    alignment = json.loads(cache.read_text())
    assert alignment["eventHash"] == digest(events) and alignment["audioHash"] == META["hash"]
    terms = ["东山口", "中山大学", "公众参与", "环评法", "环境影响评价", "简化"]
    sample, anchors, openers, final_lag, intervals = [], [], [], [], []
    changes = 0
    for r, record in zip(finals, alignment["rows"], strict=True):
        e = r["event"]
        assert e["id"] == record["id"]
        target = norm(e["final"])
        seq = []
        last = None
        for tick in stream:
            t = tick["event"]
            if t.get("id") != e["id"] or "partial" not in t:
                continue
            assert t["replace"] and tick["at"] <= r["at"]
            partial = norm(t["partial"])
            if partial == last or (not partial and last is None):
                continue
            if seq:
                intervals.append(tick["at"] - seq[-1][0])
            seq.append((tick["at"], correspondence(partial, target)))
            last = partial
        changes += len(seq)
        seq.append((r["at"], list(range(len(target)))))
        openers.append(seq[0][0] - round(1000 * e["at"]))
        final_lag.append(r["at"] - round(1000 * e["to"]))
        start = end = 0
        offsets = []
        for length, ts, te, prob in record["units"]:
            chunk = norm(e["final"][start : start + length])
            start += length
            if not chunk:
                continue
            a, b = end, end + len(chunk)
            assert target[a:b] == chunk
            end = b
            first, stable, early = arrivals(seq, a, b)
            info = {
                "id": e["id"],
                "offset": a,
                "length": b - a,
                "start": ts,
                "end": te,
                "probability": prob,
                "first": first,
                "stable": stable,
                "beforeFinal": early,
                "firstFromStart": first - ts,
                "firstFromEnd": first - te,
                "stableFromEnd": stable - te,
            }
            sample.append(info)
            offsets.extend([info] * len(chunk))
        assert end == len(target)
        for term in terms:
            for hit in re.finditer(term, target):
                a, b = hit.span()
                first, stable, early = arrivals(seq, a, b)
                ts, te = offsets[a]["start"], offsets[b - 1]["end"]
                anchors.append(
                    {
                        "id": e["id"],
                        "term": term,
                        "start": ts,
                        "end": te,
                        "first": first,
                        "stable": stable,
                        "firstFromEnd": first - te,
                        "stableFromEnd": stable - te,
                        "final": r["at"],
                        "exactUnitEdges": offsets[a]["offset"] == a
                        and offsets[b - 1]["offset"] + offsets[b - 1]["length"] == b,
                    }
                )
    valid = [u for u in sample if 0 < u["end"] - u["start"] <= 1200]
    # Exclude podcast introduction and closing credits by speaker boundaries.
    body = [u for u in valid if 13 <= int(u["id"].split("-")[-1]) <= 68]
    ticks = [t for t in stream if "partial" in t["event"] or "final" in t["event"]]
    emptyAfterFinal = [
        b["at"] - a["at"]
        for a, b in itertools.pairwise(ticks)
        if a["event"].get("final") and b["event"].get("partial") == ""
    ]
    data = {
        "audioSHA256": META["hash"],
        "eventsSHA256": digest(events),
        "duration": META["duration"],
        "model": alignment["model"],
        "nonemptyFinals": len(finals),
        "normalizedPartialChanges": changes,
        "emptyAfterFinal": len(emptyAfterFinal),
        "emptyWithin100ms": sum(t <= 100 for t in emptyAfterFinal),
        "units": len(sample),
        "usable": len(valid),
        "firstPartialAfterAsrStart": stats(openers),
        "finalAfterAsrEnd": stats(final_lag),
        "normalizedUpdateInterval": stats(intervals),
        "valid": describe(valid),
        "mainTalk": describe(body),
        "highProbability": describe([u for u in valid if u["probability"] >= 0.5]),
        "mainTalkAnchors": sorted(
            [a for a in anchors if 79370 <= a["start"] < 848100], key=lambda a: a["start"]
        ),
    }
    (OUT / "timings.csv").write_text(
        ",".join(sample[0]) + "\n" + "".join(",".join(map(str, row.values())) + "\n" for row in sample)
    )
    (OUT / "metrics.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n")
    print(
        json.dumps({k: v for k, v in data.items() if k != "mainTalkAnchors"}, ensure_ascii=False, indent=2)
    )
    for item in data["mainTalkAnchors"]:
        if item["term"] == "中山大学" or item["start"] >= 500000 and item["term"] in ("东山口", "简化"):
            print(item)


if __name__ == "__main__":
    if not cache.exists() or "--realign" in sys.argv:
        cache.write_text(json.dumps(align(), ensure_ascii=False))
    analyze()
