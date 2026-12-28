"""Compare local, real-time ASR runs using the existing *historical* word alignment.
A common text anchor avoids scoring one run against its own final transcript.
"""
from collections import defaultdict
from hashlib import sha256
import json
from math import ceil
from pathlib import Path
import re
from statistics import median
import sys

out = Path("output/语速迭代")
alignment = json.loads(Path("output/城市规划字幕对齐/alignment.json").read_text())
source = Path("output/观众探索验证/证据与多核心原声/原声/events.ndjson").read_bytes()
assert sha256(source).hexdigest() == alignment["eventHash"]
record = [json.loads(s)["event"] for s in source.splitlines()]
finals = {s["id"]: s for s in record if s.get("final")}


def norm(text):
    return "".join(c.lower() for c in text if c.isalnum())


def match(s, target, prefix=False):
    """Reference -> decoded positions for exact, ordered matches. Drafts can stop early."""
    n, m = len(s), len(target)
    cost = [list(range(m + 1))]
    for i, ch in enumerate(s):
        row = [i + 1]
        above = cost[-1]
        for j, ref in enumerate(target):
            row.append(min(above[j] + (ch != ref), row[-1] + 1, above[j + 1] + 1))
        cost.append(row)
    i = n
    j = min(range(m + 1), key=lambda j: (cost[n][j], abs(j - n))) if prefix else m
    mapping = [None] * m
    while i and j:
        same = s[i - 1] == target[j - 1]
        if cost[i][j] == cost[i - 1][j - 1] + (not same):
            i -= 1
            j -= 1
            if same:
                mapping[j] = i
        elif cost[i][j] == cost[i - 1][j] + 1:
            i -= 1
        else:
            j -= 1
    return mapping


def reference(run):
    start, end = round(1000 * run["start"]), round(1000 * run["end"])
    text, units, anchors = "", [], []
    for row in alignment["rows"]:
        final = finals[row["id"]]["final"]
        p = 0
        for length, t0, t1, _ in row["units"]:
            word = norm(final[p:p+length])
            p += length
            if not word or not start <= (t0+t1)/2 < end:
                continue
            if 0 < t1 - t0 <= 1200:
                units.append((len(text), len(text)+len(word), t1-start, word))
            anchors.extend([t1-start]*len(word))
            text += word
    terms = []
    for name in run["terms"].split("、"):
        word = norm(name)
        if not word:
            continue
        i = text.find(word)
        while i >= 0:
            terms.append((i, i+len(word), anchors[i+len(word)-1], word))
            i = text.find(word, i+1)
    return text, units, terms


def contiguous(indices):
    return indices[0] is not None and all(x == indices[0]+i for i,x in enumerate(indices))


def decipher(run):
    assert run["audioHash"] == alignment["audioHash"]
    target, units, terms = reference(run)
    hypotheses, spoken, positions = defaultdict(list), "", []
    starts, delays, opener, revised = [], [], [], 0
    for e in run["events"]:
        s = e["item"]
        final = "final" in s
        if not final and "partial" not in s:
            continue
        text = norm(s["final" if final else "partial"])
        if not text and not final:
            continue
        seq = hypotheses[s["id"]]
        if seq:
            prev = seq[-1][1]
            # Count letters removed or replaced, ignoring trailing additions.
            revised += match(text, prev).count(None)
        seq.append((e["ms"],text))
        if not final:
            continue
        idx = len(starts)
        starts.append((s["at"],s["to"]))
        if seq[0][1]:
            opener.append(seq[0][0] - round(s["at"]*1000))
        delays.append(e["ms"] - round(s["to"]*1000))
        firsts = [(ms, match(h,text,True)) for ms,h in seq]
        positions.extend((idx,i,firsts) for i in range(len(text)))
        spoken += text
    mapping = match(spoken,target)
    def timings(items):
        for a,b,end,word in items:
            hit = mapping[a:b]
            if not contiguous(hit):
                continue
            turn,l,seq = positions[hit[0]]
            other,r,_ = positions[hit[-1]]
            if turn != other:
                continue
            hits = [j for j,(_,m) in enumerate(seq) if contiguous(m[l:r+1])]
            assert hits and hits[-1] == len(seq)-1
            last = hits[-1]
            for j in reversed(hits[:-1]):
                if j != last-1:
                    break
                last = j
            yield dict(index=a,word=word,end=end,first=seq[hits[0]][0]-end,
                       stable=seq[last][0]-end,draft=(last<len(seq)-1),turn=turn)
    return dict(eligible=len(units),units=list(timings(units)),terms=list(timings(terms)),allTerms=len(terms),
                opener=opener,delays=delays,starts=starts,spoken=spoken,revised=revised,
                draftSteps=sum(1 for e in run["events"] if e["item"].get("partial")),
                work=[j["ms"] for j in run["jobs"] if j["mode"]=="draft"],
                load=sum(j["ms"] for j in run["jobs"]),first=opener[0] if opener else None,
                final=[e["item"] for e in run["events"] if "final" in e["item"]],
                skew=max(map(abs,run["lags"])),drain=run["events"][-1]["ms"]-100*run["total"])


def stats(values):
    vals = sorted(values)
    if not vals:
        return {}
    return dict(n=len(vals),median=median(vals),p90=vals[ceil(len(vals)*.9)-1],
                max=vals[-1],negative=sum(v<0 for v in vals),within1s=sum(v<=1000 for v in vals),
                over2s=sum(v>2000 for v in vals))


def summary(records):
    def rows(key):
        return [v for r in records for v in r[key]]
    units = rows("units")
    return dict(eligible=sum(r["eligible"] for r in records),matched=len(units),
                first=stats(u["first"] for u in units),stable=stats(u["stable"] for u in units),
                reverted=sum(u["stable"]>u["first"] for u in units),
                beforeFinal=sum(u["draft"] for u in units),
                turnOpener=stats(rows("opener")),finalDelay=stats(rows("delays")),
                draftWork=stats(rows("work")),totalWork=sum(r["load"] for r in records),
                maxFrameJitter=max(r["skew"] for r in records),
                draftUpdates=sum(r["draftSteps"] for r in records),
                revised=sum(r["revised"] for r in records),
                finalChars=sum(len(r["spoken"]) for r in records),
                terms=sum(r["allTerms"] for r in records),
                termStable=stats(u["stable"] for u in rows("terms")),
                termInDraft=sum(u["draft"] for u in rows("terms")))


def compare(labels, clips):
    """Score changed segmentation as well as identical cuts. Pair on reference
    positions, so dropping a difficult word cannot improve the common set."""
    runs, report = {label: [] for label in labels}, {}
    assert len(runs) == len(labels) >= 2
    for clip in clips:
        raw = [json.loads((out/f"{label}-{clip}.json").read_text()) for label in labels]
        keys = ("audioHash", "pcmHash", "provider", "terms", "start", "end", "total",
                "preload", "timing", "budget", "device")
        trace_pair = (len(raw) == 2 and raw[0].get("timing") == "wall"
                      and raw[1].get("timing") == "trace"
                      and raw[1].get("traceFile") == f"{labels[0]}-{clip}.json")
        if trace_pair:
            assert raw[0]["lags"] == raw[1]["lags"]
            def schedule(r):
                return [(j["mode"], j["frame"], j["start"], j["ms"]) for j in r["jobs"]]
            assert schedule(raw[0]) == schedule(raw[1])
        for r in raw:
            assert r["name"] == clip and r["events"][-1]["item"].get("end")
            for k in keys:
                if trace_pair and k == "timing":
                    continue
                assert raw[0].get(k) == r.get(k), f"unmatched {clip}: {k}"
            if r.get("timing") == "fixed-load":
                assert not any(r["lags"]) and all(j["ms"] == r["budget"][j["mode"]] for j in r["jobs"])
        data = [decipher(r) for r in raw]
        common = set.intersection(*({u["index"] for u in d["units"]} for d in data))
        report[clip] = {
            "sameFinals": all(d["final"] == data[0]["final"] for d in data),
            "sameCuts": all(d["starts"] == data[0]["starts"] for d in data),
            "duration": raw[0]["total"]/10, "commonCount": len(common),
            "conditions": {k: raw[0].get(k) for k in keys}, "reference": reference(raw[0])[0],
        }
        if trace_pair:
            report[clip]["conditions"]["timing"] = "wall vs exact schedule replay"
        for label, d, r in zip(labels, data, raw):
            runs[label].append(d)
            paired = [u for u in d["units"] if u["index"] in common]
            report[clip][label] = {
                **summary([d]), "names": d["terms"], "openers": d["opener"], "drain": d["drain"],
                "starts": d["starts"], "spoken": d["spoken"], "clipOpener": d["first"],
                "timing": r.get("timing", "wall"), "loadStart": r.get("loadStart"), "loadEnd": r.get("loadEnd"),
                "commonFirst": stats(u["first"] for u in paired),
                "commonStable": stats(u["stable"] for u in paired),
                "longest": sorted(d["units"], key=lambda u: -u["stable"])[:6],
                "decodeMs": stats(j.get("decodeMs", j["ms"]) for j in r["jobs"] if j["mode"] == "draft"),
                "source": f"{label}-{clip}.json",
            }
    report["all"]={label:summary(data) for label,data in runs.items()}
    return report


if __name__=="__main__":
    before, after, *clips = sys.argv[1:]
    labels = [*before.split(","), after]
    clips = clips or ["opening","wetland","university","long"]
    assert all(re.fullmatch(r"[a-zA-Z0-9_-]+", s) for s in labels+clips)
    report = compare(labels, clips)
    print(json.dumps(report["all"],ensure_ascii=False,indent=2))
    with (out/("-".join(labels+clips)+".json")).open("x") as f:
        f.write(json.dumps(report,ensure_ascii=False,indent=2)+"\n")
