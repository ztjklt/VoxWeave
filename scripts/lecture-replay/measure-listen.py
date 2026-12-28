"""Measure visible caption samples from listen-mac.mjs. Run from the project root."""

import argparse
import csv
import json
import math
import re
import runpy
from collections import defaultdict
from difflib import SequenceMatcher
from pathlib import Path
from statistics import median

# Same seven historical word ends as check-actions.mjs. The two 保留 anchors
# belong to different reference offsets, even though they share a spelling.
KEYWORDS = [
    ("推平", "推平", 394720), ("描河", "填", 397900), ("填埋", "填埋", 398260),
    ("开始倾倒", "砍", 401540), ("保留水道", "保留", 491470),
    ("保留林木", "保留", 494610), ("补种计划旗", "补种", 500870),
]
LEAD_MS, LATE_MS = 400, 20000
DIGITS = dict(zip("零〇一二两三四五六七八九", "001223456789"))
NUMBERS = re.compile(r"[0-9零〇一二两三四五六七八九十百千万亿]+|.")
COUNTER = re.compile(r"(?:多|余)?(?:条|亩|年|公顷|个|棵|位|次|人|天|月|公里|米)")


def number(text):
    if text.isascii():
        return text if text.isdigit() else None
    if all(c in DIGITS for c in text):
        return "".join(DIGITS[c] for c in text)
    m = re.fullmatch(r"([一二两三四五六七八九]?)([十百千])([一二三四五六七八九]?)", text)
    if m:
        head, scale, tail = m.groups()
        if scale == "十" or (head and not tail):
            return str(int(DIGITS.get(head, "1")) * {"十": 10, "百": 100, "千": 1000}[scale]
                       + int(DIGITS.get(tail, "0")))
    return None


def tokenize(text, river_alias):
    # Offsets always refer to norm() of the original string. A numeral is
    # indivisible: an exact hit on "3" must not match the first digit of "300".
    original = text
    if river_alias:
        text = re.sub(r"河冲(?!刷|积|走|毁)", "河涌", text)
    tokens, boundaries, originals = [], {0: 0}, []
    for m in NUMBERS.finditer(text):
        word = m[0]
        has_counter = COUNTER.match(text, m.end())
        numeric = number(word) if word.isdigit() or has_counter else None
        if numeric is not None:
            tokens.append("#" + numeric)
            originals.append(original[m.start():m.end()])
        else:
            for i in range(m.start(), m.end()):
                tokens.append(text[i])
                originals.append(original[i])
                boundaries[i + 1] = len(tokens)
        boundaries[m.end()] = len(tokens)
    return tokens, boundaries, originals


def references(align, run, start, finish):
    """Build contiguous token ranges; retain all eligible rows even when unmatched."""
    cached = json.loads((align["OUT"] / "alignment.json").read_text())
    if run["hash"] != cached["audioHash"] or run["hash"] != align["META"]["hash"]:
        raise ValueError("录音与历史对齐来源不同")
    if cached["eventHash"] != align["digest"](align["events"]):
        raise ValueError("历史定稿与对齐缓存不同")
    river_alias = "河涌=河冲" in run.get("terms", "")
    tokens, targets, turns, clipped_keywords = [], [], [], set()
    with (align["OUT"] / "timings.csv").open() as f:
        rows = defaultdict(list)
        for r in csv.DictReader(f):
            rows[r["id"]].append(r)
    excluded = defaultdict(int)
    for final in align["finals"]:
        item = final["event"]
        words = rows[item["id"]]
        word_starts = {int(r["offset"]): int(r["start"]) for r in words}
        ref = align["norm"](item["final"])
        sequence, boundaries, _ = tokenize(ref, river_alias)
        base = len(tokens)
        tokens.extend(sequence)
        tokens.append(None)  # A phrase cannot cross a historical utterance boundary.
        left, right = min(int(r["start"]) for r in words), max(int(r["end"]) for r in words)
        if right >= start and left < finish:
            turns.append((left, right, base, len(tokens)))
        for r in words:
            t0, t1 = int(r["start"]), int(r["end"])
            a, b = int(r["offset"]), int(r["offset"]) + int(r["length"])
            if not (0 <= a < b <= len(ref)):
                raise ValueError(f"字组偏移错误 {item['id']} {a}")
            anchors = []
            for label, word, end in KEYWORDS:
                if end != t1 or t1 <= t0:
                    continue
                begin = b - len(word)
                if begin not in word_starts or ref[begin:b] != word:
                    raise ValueError(f"关键词对齐错位 {label} {t1}")
                onset = word_starts[begin]
                if onset < start <= end or onset < finish < end:
                    clipped_keywords.add(label)
                elif start <= onset and end <= finish:
                    anchors.append((label, begin, onset))
            if t1 < start or t0 >= finish:
                continue
            if t0 < start or t1 > finish:
                excluded["clipBoundary"] += 1
                continue
            if not 0 < t1 - t0 <= 1200:
                excluded["invalidDuration"] += 1
                continue

            for label, begin, onset in [(None, a, t0), *anchors]:
                row = dict(id=item["id"], offset=begin, reference=ref[begin:b],
                           startMs=onset, endMs=t1, context=ref[max(0, begin-7):b+7])
                if begin in boundaries and b in boundaries:
                    row["span"] = (base + boundaries[begin], base + boundaries[b])
                if label:
                    row["keyword"] = label
                targets.append(row)

    return tokens, turns, targets, dict(excluded), river_alias, clipped_keywords


def unique(phrase, seq):
    n = len(phrase)
    return sum(seq[i:i+n] == phrase for i in range(len(seq)-n+1)) == 1


def complete_window(row, start, first_sample, last_sample):
    return (first_sample <= max(start, row["startMs"] - LEAD_MS)
            and last_sample >= row["endMs"] + LATE_MS)


def match_side(samples, side, ref, turns, targets, norm, river_alias, start):
    # The time window limits latency, not ambiguity. A delayed caption
    # from an earlier turn must not become unique when that turn ages out.
    phrase_starts = defaultdict(list)
    for _, _, a, b in turns:
        for pos in range(a, b - 2):
            phrase_starts[tuple(ref[pos:pos+3])].append(pos)
    begins, ends = defaultdict(list), defaultdict(list)
    for i, row in enumerate(targets):
        if "span" in row:
            a, b = row["span"]
            begins[a].append(i)
            ends[b].append(i)
    hits, variants, ambiguous = {}, defaultdict(dict), {}
    previous = None
    for sample_index, sample in enumerate(samples):
        ms = start + round(sample["time"] * 1000)
        caption = norm(sample[side]["caption"])
        if caption == previous:
            continue
        previous = caption
        if not caption or ms < start:
            continue
        visible, _, literal = tokenize(caption, river_alias)
        nearby = [(a, b) for lo, hi, a, b in turns if hi >= ms - LATE_MS and lo <= ms + LEAD_MS]
        if not nearby:
            continue
        offset, stop = nearby[0][0], nearby[-1][1]
        window = ref[offset:stop]
        blocks = SequenceMatcher(None, window, visible, autojunk=False).get_matching_blocks()
        for a, b, n in blocks:
            phrase = window[a:a+n]
            if n < 3 or len(set(phrase)) < 2:
                continue
            left, right = offset + a, offset + a + n
            locations = [p for p in phrase_starts[tuple(phrase[:3])] if ref[p:p+n] == phrase]
            repeated = len(locations) != 1 or not unique(phrase, visible)
            for occurrence in locations:
                for pos in range(occurrence, occurrence + n):
                    for i in begins.get(pos, ()):
                        row = targets[i]
                        if (i in hits or row["span"][1] > occurrence + n or
                                not row["startMs"] - LEAD_MS <= ms <= row["endMs"] + LATE_MS):
                            continue
                        if repeated:
                            ambiguous.setdefault(i, sample_index)
                            continue
                        k = b + pos - occurrence
                        length = row["span"][1] - pos
                        excerpt = "".join(literal[max(b, k-4):min(b+n, k+length+4)])
                        hits[i] = dict(firstMs=ms, delayMs=ms-row["endMs"],
                                       sampleIndex=sample_index, visibleExcerpt=excerpt)
            if repeated:
                continue
            # Only flag a one-token substitution after a distinctive left
            # context. Demand a matching right flank or the end of this draft.
            j = b + n
            if n < 4 or j >= len(visible) or right >= stop or ref[right] in (None, visible[j]):
                continue
            if j + 1 != len(visible) and (
                j + 3 > len(visible) or visible[j+1:j+3] != ref[right+1:right+3]
            ):
                continue
            for i in ends.get(right + 1, ()):
                row = targets[i]
                if (i not in hits and row["span"][0] >= left and
                        row["startMs"] - LEAD_MS <= ms <= row["endMs"] + LATE_MS):
                    k = b + row["span"][0] - left
                    shown = "".join(literal[k:j+1])
                    variants[i].setdefault(shown, ms)
    return hits, variants, ambiguous


def summarize_side(targets, side, hits, variants, ambiguous):
    delays = []
    reasons = defaultdict(int)
    unmatched_incomplete = 0
    for i, row in enumerate(targets):
        hit = hits.get(i)
        unit = "keyword" not in row
        if hit and hit["delayMs"] >= 0:
            row[side] = hit
            if unit:
                delays.append(hit["delayMs"])
        else:
            observation = dict(firstMs=None, delayMs=None)
            if hit:
                status = "earlyMatch"
                observation["earlyCandidate"] = hit
            elif "span" not in row:
                status = "partialNumber"
            elif i in ambiguous:
                status = "ambiguousContext"
                observation["ambiguousSampleIndex"] = ambiguous[i]
            elif not row["observationComplete"]:
                status = "insufficientObservation"
            else:
                status = "unmatched"
            observation["status"] = status
            row[side] = observation
            if unit:
                reasons[status] += 1
                unmatched_incomplete += not row["observationComplete"]
        if i in variants:
            row[side]["possibleVariants"] = [
                dict(text=text, atMs=time) for text, time in variants[i].items()
            ]
    missing = sum(reasons.values())
    return dict(eligible=len(delays)+missing, paired=len(delays), unmatched=missing,
                unmatchedPartialNumber=reasons.get("partialNumber", 0),
                unmatchedReasons=dict(reasons), unmatchedIncompleteWindow=unmatched_incomplete,
                medianMs=median(delays) if delays else None,
                p95Ms=sorted(delays)[math.ceil(.95*len(delays))-1] if delays else None,
                negative=reasons.get("earlyMatch", 0), within1s=sum(d <= 1000 for d in delays))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path)
    path = parser.parse_args().input
    if not path.name.endswith("-listen.json"):
        parser.error("输入文件名应以 -listen.json 结尾")
    run = json.loads(path.read_text())
    start, finish = round(run["start"] * 1000), round((run["start"] + run["duration"]) * 1000)
    samples = run["samples"]
    if (not samples or finish <= start or not all(math.isfinite(s["time"]) for s in samples)
            or any(a["time"] > b["time"] for a, b in zip(samples, samples[1:]))):
        raise ValueError("采样时钟无效")
    align = runpy.run_path("scripts/align-live-captions.py")
    ref, turns, targets, excluded, river_alias, clipped = references(align, run, start, finish)
    # Only changed states are logged. The last actual sample is a conservative
    # lower bound; duration, ASR drain packets and video tails are not UI samples.
    observed_from = start + round(samples[0]["time"] * 1000)
    observed_through = start + round(samples[-1]["time"] * 1000)
    for row in targets:
        row["observationComplete"] = complete_window(row, start, observed_from, observed_through)
    report = dict(input=path.name, audioHash=run["hash"], clipStartMs=start, clipEndMs=finish,
                  samples=len(samples), excluded=excluded, equivalentRiverSpelling=river_alias,
                  observedFromMs=observed_from, observedThroughMs=observed_through,
                  clock="原演讲毫秒 = start × 1000 + samples.time × 1000；取各端 caption 首次采样命中。",
                  method="同一历史句内至少3个连续规范化符号，至少2种，在与录音相交的全部历史句和当前字幕中各唯一。"
                         "完整覆盖字组才配对；起音前400毫秒至词末后20秒内查找。首个唯一匹配早于词末则单列复核。"
                         "只统计完全位于录音内、时长大于0且不超过1200毫秒的历史字组。",
                  limits="强制对齐和采样时刻均为估计。配对率不是准确率，首次命中不代表此后稳定。"
                         "数词仅合并常见等价写法，河冲按本场词表对应河涌；不把红素或填满折成正确词。"
                         "异字候选仅报告强左上下文后的一处替换，也可能是增删字或草稿改口。"
                         "未配对原因互斥；unmatchedIncompleteWindow 跨原因统计两端采样未覆盖完整查找时段的未配对字组。"
                         "采样只记录状态变化，首末采样时间给出保守边界。分位数和一秒内计数仅使用非负配对。",
                  keywords=[], units=[])
    for side in ("presenter", "audience"):
        hits, variants, ambiguous = match_side(samples, side, ref, turns, targets, align["norm"], river_alias, start)
        report[side] = summarize_side(targets, side, hits, variants, ambiguous)
    keywords = {}
    for row in targets:
        row.pop("span", None)
        if "keyword" in row:
            keywords[row["keyword"]] = row
        else:
            report["units"].append(row)
    for label, word, end in KEYWORDS:
        if label not in keywords and label not in clipped and start < end <= finish:
            raise ValueError(f"片段内缺少历史关键词 {label} {end}")
        report["keywords"].append(keywords.get(label, dict(keyword=label, reference=word, endMs=end,
                                                           status="clipBoundary" if label in clipped else "outsideClip")))
    output = path.with_name(path.name.removesuffix("-listen.json") + "-delay.json")
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False) + "\n")
    print(output, json.dumps({s: report[s] for s in ("presenter", "audience")}, ensure_ascii=False))


if __name__ == "__main__":
    main()
