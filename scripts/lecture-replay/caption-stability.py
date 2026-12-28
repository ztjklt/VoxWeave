"""Offline audit of sampled caption revisions against historical word-end timings."""
import argparse
import hashlib
import json
import math
import os
from pathlib import Path
import runpy
import tempfile
from typing import NamedTuple

# Reuse the same offline token equivalences, uniqueness checks and reference
# offsets as the first-hit report. Loading this helper does not run its CLI.
MEASURE = runpy.run_path(str(Path(__file__).with_name("measure-listen.py")))
ROOT = Path(__file__).resolve().parents[2]
PASSAGES = {"loss": (374000, 418600), "promise": (484000, 509600)}
SIDES = ("presenter", "audience")


def norm(text):
    return "".join(c.lower() for c in text if c.isalnum())


def read_reference(run, start, finish):
    # timings.csv stores offsets/lengths, not the historical text itself.
    archive = ROOT / "output/观众探索验证/证据与多核心原声/原声"
    events = (archive / "events.ndjson").read_bytes()
    finals = [r for line in events.splitlines() if (r := json.loads(line))["event"].get("final")]
    align = {"OUT": ROOT / "output/城市规划字幕对齐", "finals": finals,
             "events": events, "META": json.loads((archive / "input.json").read_text()),
             "digest": lambda b: hashlib.sha256(b).hexdigest(), "norm": norm}
    return MEASURE["references"](align, run, start, finish)


def track(observations, end_ms, complete):
    """Observations are changes of caption, not periodic positive sightings."""
    first = candidate = last_match = None
    variants = []
    ambiguous = []
    exited = False
    for ms, state, text in observations:
        if state == "match":
            last_match = ms
            if first is None:
                first = ms
            if candidate is None:
                candidate = ms
            exited = False
        elif state == "variant":
            variants.append({"atMs": ms, "shown": text})
            candidate = None
            exited = False
        elif state == "uncertain":
            if first is not None:
                ambiguous.append(ms)
            candidate = None
            exited = False
        elif state == "away" and candidate is not None:
            # Empty/new text or a rolling suffix supplies no evidence of a
            # correction. Never call merely disappearing a wrong reading.
            exited = True
    if first is None:
        status = "unmatched"
    elif candidate is None:
        status = "noConfirmedReturn"
    elif last_match < end_ms:
        status = "earlyOnly"
    elif not complete or not exited:
        status = "incompleteFollowup"
    else:
        status = "observedStable"
    stable = candidate if status == "observedStable" else None
    return {"firstMs": first, "firstDelayMs": None if first is None else first - end_ms,
            "stableMs": stable, "stableDelayMs": None if stable is None else stable - end_ms,
            "unmatched": first is None, "status": status, "completeWindow": complete,
            "observedVariant": bool(variants),
            "regressedAfterMatch": any(first is not None and v["atMs"] > first for v in variants),
            "variants": variants, "uncertainAfterMatchMs": ambiguous}


class Packet(NamedTuple):
    ms: float
    turn: str
    text: str
    final: bool


def packet_history(run, start):
    # Packet times are recorder times and sample times are audio times. Time
    # alone is never a join key. Keep delivery order even for identical text.
    packets = []
    for event in run.get("packets", []):
        item = event["item"]
        text = item.get("final") or item.get("partial")
        if text and item.get("id") and isinstance(event.get("ms"), (int, float)):
            packets.append(Packet(start + event["ms"], item["id"], norm(text), bool(item.get("final"))))
    return packets


def bind_caption(packets, ms, caption):
    if len(caption) < 4:
        return None, False
    nearby = [i for i, p in enumerate(packets) if abs(p.ms - ms) <= 1000
              and p.text.endswith(caption) and p.text.count(caption) == 1]
    # Repetition in another turn or competing hidden prefixes cannot prove
    # which hypothesis a screen displayed. Use the earliest identical packet.
    if len({(packets[i].turn, packets[i].text) for i in nearby}) == 1:
        return nearby[0], False
    return None, bool(nearby)


def packet_transition(packets, prior, current, caption, word):
    if prior is None or current is None:
        return None
    old_index, old_caption = prior
    if current < old_index:
        return None
    old, new = packets[old_index], packets[current]
    steps = packets[old_index:current + 1]
    if new.turn != old.turn:
        final = next((i for i, p in enumerate(steps) if p.final), None)
        if (final is not None and final < len(steps) - 1
                and all(p.turn == old.turn and p.text.startswith(old.text) for p in steps[:final + 1])
                and all(p.turn == new.turn for p in steps[final + 1:])
                and not any(new.text[i:i+4] in steps[final].text for i in range(len(new.text) - 3))):
            return "away", {"reason": "finalThenNewTurn", "previousId": old.turn, "nextId": new.turn,
                            "finalPacketMs": steps[final].ms}
        return None
    if any(p.turn != old.turn for p in steps) or old_caption.count(word) != 1:
        return None
    pos = len(old.text) - len(old_caption) + old_caption.index(word)
    visible_from = len(new.text) - len(caption)
    if (pos + len(word) <= visible_from and
            all(p.text.startswith(old.text) for p in steps)):
        return "away", {"reason": "visibleSuffixPastKeyword", "id": new.turn,
                        "wordOffset": pos, "visibleFrom": visible_from}
    # A one-character change immediately before a retained word can break
    # historical matching. Require the same unique word at the same offset,
    # four unchanged leading characters and no intervening contradictory draft.
    if (visible_from <= pos and pos >= 5 and
            all(p.text.startswith(old.text[:pos - 1]) and p.text[pos:].startswith(old.text[pos:])
                and p.text.count(word) == 1 for p in steps)):
        return "match", {"reason": "sameTurnSamePosition", "id": new.turn, "wordOffset": pos}
    return None


def sample_roll(previous, current, word):
    """A visible suffix strictly after the old word becomes the new prefix."""
    width = len(word)
    positions = [i for i in range(len(previous) - width + 1) if previous[i:i+width] == word]
    if len(positions) != 1:
        return False
    rest = len(previous) - positions[0] - width
    return any(previous[-n:] == current[:n] for n in range(4, min(rest, len(current)) + 1))


def keyword_report(row, changes, side, ref, turns, river_alias, start, first_sample, last_sample, packets=()):
    a, b = row["span"]
    # A visible left flank with an unlocatable target is ambiguous. A
    # suffix scrolling off to the left has no such flank.
    flank = ref[max(0, a - 4):a]
    lo = row["startMs"] - MEASURE["LEAD_MS"]
    hi = row["endMs"] + MEASURE["LATE_MS"]
    observations = []
    evidence = []
    active = False
    prior = None
    previous_match = []
    previous_ms = None
    word = "".join(ref[a:b])
    for ms, sample, tokens in changes:
        if not lo <= ms <= hi:
            continue
        hits, variants, ambiguous = MEASURE["match_side"](
            [sample], side, ref, turns, [row], norm, river_alias, start)
        choices = list(variants.get(0, {}))
        caption = norm(sample[side]["caption"])
        current, competing = bind_caption(packets, ms, caption)
        shown = None
        if 0 in hits and not choices:
            state = "match"
        elif 0 not in hits and 0 not in ambiguous and len(choices) == 1:
            state, shown = "variant", choices[0]
        elif choices or ambiguous:
            state = "uncertain"
        else:
            # Accept a nonempty exit only when the new leading context can
            # be placed downstream. A rewritten line that cannot be located
            # proves neither a regression nor stability.
            prefix = tokens[:8]
            locations = ([i for i in range(len(ref) - len(prefix) + 1)
                          if ref[i:i + len(prefix)] == prefix] if len(prefix) >= 4 and active else [])
            moved_on = (len(locations) == 1 and locations[0] >= b
                        and sample_roll(previous_match, tokens, ref[a:b]))
            transition = packet_transition(packets, prior, current, caption, word)
            if transition:
                state, detail = transition
                evidence.append({"atMs": ms, "previousSampleMs": previous_ms,
                                 "previousPacketMs": packets[prior[0]].ms, "nextPacketMs": packets[current].ms,
                                 **detail, "visible": caption})
            else:
                flank_visible = len(flank) == 4 and any(tokens[i:i+4] == flank for i in range(len(tokens) - 3))
                # Reserve sample-only matching for a pair without competing
                # or partial packet evidence.
                if prior is not None or current is not None or competing:
                    moved_on = False
                state = "uncertain" if flank_visible or (tokens and active and not moved_on) else "away"
                if state == "away" and active and moved_on:
                    evidence.append({"atMs": ms, "reason": "sampledDownstreamSuffix", "visible": caption})
        prior = (current, caption) if state == "match" and current is not None else None
        previous_match = tokens if state == "match" and not competing else []
        previous_ms = ms
        active = state != "away"
        observations.append((ms, state, shown))
    complete = MEASURE["complete_window"](row, start, first_sample, last_sample)
    result = track(observations, row["endMs"], complete)
    result["transitionEvidence"] = evidence
    return result


def unit_coverage(units, hits):
    """Rank contiguous unpaired reference groups by summed aligned speech time."""
    best = []
    best_duration = -1
    current = []
    duration = paired = 0
    for row, hit in zip(units, hits):
        if hit:
            paired += 1
            current, duration = [], 0
            continue
        if current:
            prior = current[-1]
            if prior["id"] != row["id"] or prior["offset"] + len(prior["reference"]) != row["offset"]:
                current, duration = [], 0
        current.append(row)
        duration += row["endMs"] - row["startMs"]
        if (duration, len(current)) > (best_duration, len(best)):
            best, best_duration = current.copy(), duration
    longest = None
    if best:
        longest = {"turn": best[0]["id"], "fromMs": best[0]["startMs"], "toMs": best[-1]["endMs"],
                   "groups": len(best), "alignedSpeechMs": best_duration,
                   "reference": "".join(r["reference"] for r in best)}
    return {"eligible": len(units), "paired": paired, "unpaired": len(units) - paired,
            "longestUnpaired": longest}


def audit(run):
    start = round(run["start"] * 1000)
    finish = round((run["start"] + run["duration"]) * 1000)
    samples = run["samples"]
    if run.get("error") or not samples or not all(math.isfinite(s["time"]) for s in samples):
        raise ValueError("录制失败或缺少有效采样")
    stamps = [start + round(s["time"] * 1000) for s in samples]
    if any(a > b for a, b in zip(stamps, stamps[1:])):
        raise ValueError("采样时间倒退")
    ref, turns, targets, excluded, alias, clipped = read_reference(run, start, finish)
    keywords = {r["keyword"]: r for r in targets if "keyword" in r}
    units = [r for r in targets if "keyword" not in r]
    packets = packet_history(run, start)
    report = {
        "audioHash": run["hash"], "clipMs": [start, finish], "observedMs": [stamps[0], stamps[-1]],
        "passagesMs": PASSAGES, "excludedGroups": excluded,
        "method": [
            "单位为原声毫秒。词末来自历史强制对齐，首次和稳定时刻均为首次采到对应字幕的时刻。负延迟单列为带符号的观测值。",
            "关键词在起音前400毫秒至词末后20秒的字幕变化中寻找唯一语境。可定位的异字候选限同一强左语境下的单符号替换，末尾或右侧也需符合条件。",
            "stableMs 是最后一轮可辨认正确读法的首次采样。词末及以后须有匹配，之后须有清屏、已核实换句或向后滚动的证据，且首末采样覆盖查找窗。仅凭画面确认滚动时，要求前屏关键词后的后缀与后屏开头至少四个符号连续相同，且其在参考文本中唯一落在该词之后。无法定位的改写仍为不确定。",
            "observedVariant 含先错后对；regressedAfterMatch 只记曾正确后又出现可定位异字。布尔值表示采样证据，不证明两次采样之间的变化。",
            "transitionEvidence 绑定本次录制中与屏幕文字相同或具有唯一可见后缀、相距不超过1秒且无竞争解释的包。换句需前句定稿保留旧文、后续包换ID；同句滚屏需原词仍在包内且已越过可见左端。同位置留词须核对中间各稿。ID或时间接近本身不算证据。",
            "覆盖率按完全落入所列区间的历史字组计算，限时长(0,1200]毫秒、首次唯一命中延迟非负。最长未配对按同一句内相邻偏移的对齐发言时长之和排名，跨句、已配对或排除的字组中断连续性。未配对仅供复核，不能判定漏听。",
        ],
        "keywords": {}, "unitCoverage": {},
    }
    for side in SIDES:
        changes = []
        previous = None
        for ms, sample in zip(stamps, samples):
            caption = norm(sample[side]["caption"])
            if caption != previous:
                tokens = MEASURE["tokenize"](caption, alias)[0]
                changes.append((ms, sample, tokens))
            previous = caption
        for label, text, end in MEASURE["KEYWORDS"]:
            entry = report["keywords"].setdefault(label, {"word": text, "wordEndMs": end})
            row = keywords.get(label)
            if row is None:
                if start < end <= finish and label not in clipped:
                    raise ValueError(f"计时表缺少片段中的关键词 {label} {end}")
                entry[side] = {"status": "outsideOrClipped", "unmatched": None}
            else:
                entry.update(turn=row["id"], offset=row["offset"], wordStartMs=row["startMs"],
                             context=row["context"])
                entry[side] = keyword_report(row, changes, side, ref, turns, alias, start, stamps[0], stamps[-1], packets)
        hits, _, _ = MEASURE["match_side"](samples, side, ref, turns, units, norm, alias, start)
        paired = [i in hits and hits[i]["delayMs"] >= 0 for i in range(len(units))]
        report["unitCoverage"][side] = {}
        for name, (lo, hi) in {"all": (start, finish), **PASSAGES}.items():
            indices = [i for i, r in enumerate(units) if lo <= r["startMs"] and r["endMs"] <= hi]
            report["unitCoverage"][side][name] = unit_coverage(
                [units[i] for i in indices], [paired[i] for i in indices])
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("recording", type=Path, help="整讲录像目录、lecture-listen.json 或 shore-listen.json")
    path = parser.parse_args().recording
    if path.is_dir():
        path = path / "lecture-listen.json"
    if path.name not in ("lecture-listen.json", "shore-listen.json"):
        parser.error("需要 lecture-listen.json 或 shore-listen.json")
    report = audit(json.loads(path.read_text(encoding="utf-8")))
    output = path.with_name(path.name.replace("-listen.json", "-caption-stability.json"))
    with tempfile.NamedTemporaryFile("w", dir=path.parent, encoding="utf-8", delete=False) as tmp:
        try:
            json.dump(report, tmp, ensure_ascii=False, indent=2, allow_nan=False)
            tmp.write("\n")
            tmp.close()
            os.replace(tmp.name, output)
        finally:
            Path(tmp.name).unlink(missing_ok=True)
    print(output)


if __name__ == "__main__":
    main()
