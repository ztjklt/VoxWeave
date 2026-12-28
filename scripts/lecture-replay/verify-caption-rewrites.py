"""Verify visible, same-utterance caption reversals from a completed lecture recording."""
import argparse
from bisect import bisect_left, bisect_right
import hashlib
import json
from pathlib import Path
import re
from tempfile import NamedTemporaryFile
from typing import NamedTuple

SIDES = ("presenter", "audience")
NUMERALS = set("零〇一二两三四五六七八九十百千万亿")


def norm(text):
    return "".join(c.lower() for c in text if c.isalnum())


class Packet(NamedTuple):
    index: int
    ms: int
    turn: str
    segment: int
    text: str


class Screen(NamedTuple):
    index: int
    ms: int
    caption: str
    text: str
    packet: Packet | None


def packets(run, start):
    records = []
    segment = 0
    ended = True
    for i, event in enumerate(run["packets"]):
        item = event["item"]
        text = item.get("final") or item.get("partial")
        if not item.get("id") or "ms" not in event:
            continue
        if ended or not records or item["id"] != records[-1].turn:
            segment += 1
        ended = "final" in item
        if text:
            records.append(Packet(i, start + event["ms"], item["id"], segment, norm(text)))
    if any(a.ms > b.ms for a, b in zip(records, records[1:])):
        raise ValueError("识别包的记录时刻倒序")
    return records


def screens(samples, side, start, records):
    times = [p.ms for p in records]
    rows = []
    last = None
    for i, sample in enumerate(samples):
        frame = sample[side]
        if "captionPhase" not in frame:
            raise ValueError("缺少字幕可见性采样")
        caption = frame["caption"]
        text = norm(caption) if frame["captionPhase"] == "visible" else ""
        if text == last:
            continue
        last = text
        ms = start + round(sample["time"] * 1000)
        nearby = records[bisect_left(times, ms - 1000):bisect_right(times, ms + 1000)]
        # Clipping exposes the suffix of a packet. Competing IDs or hidden
        # prefixes prevent a positional claim even if the timestamps are close.
        matches = [p for p in nearby if len(text) >= 6 and p.text.endswith(text)]
        binding = None
        if len({(p.segment, p.text) for p in matches}) == 1:
            candidate = matches[0]
            if candidate.text.find(text) == candidate.text.rfind(text):
                binding = candidate
        rows.append(Screen(i, ms, caption, text, binding))
    return rows


def evidence(row, offset, shown):
    return dict(sampleIndex=row.index, sourceMs=row.ms, caption=row.caption, shown=shown,
                visibleOffset=offset - (len(row.packet.text) - len(row.text)),
                packetIndex=row.packet.index, packetRecorderMs=row.packet.ms)


def examine(unit, side, rows, first_row, river_alias):
    word = unit["reference"]
    off = min(7, unit["offset"])  # measure-listen keeps up to seven preceding characters.
    context = unit["context"]
    if context[off:off + len(word)] != word:
        raise ValueError("严格报告字组与上下文错位")
    left, right = context[max(0, off - 3):off], context[off + len(word):off + len(word) + 2]
    if (len(left) != 3 or len(right) != 2 or not re.fullmatch(r"[一-鿿]+", word)
            or NUMERALS.intersection(word)):
        return None
    first = rows[first_row]
    phrase = left + word + right
    excerpt = unit[side]["visibleExcerpt"]
    if (not first.packet or phrase not in first.text or excerpt not in first.text
            or first.ms != unit[side]["firstMs"]):
        return None
    # Require the strict excerpt and the local flanks to locate the same
    # occurrence. A separate occurrence elsewhere on the line is insufficient.
    pos = first.text.find(phrase) + len(left)
    if (excerpt.find(word) < 0 or excerpt.find(word) != excerpt.rfind(word)
            or first.text.find(excerpt) != first.text.rfind(excerpt)
            or first.text.find(excerpt) + excerpt.index(word) != pos):
        return None
    pos += len(first.packet.text) - len(first.text)
    # Lookahead counts overlapping locations too. Keep both flanks visible
    # and their absolute packet offset fixed for the entire evidence chain.
    window = re.compile(f"(?={re.escape(left)}(.{{{len(word)}}}){re.escape(right)})")
    cycles = []
    last_correct = first
    wrong = None
    previous_packet = first.packet.index
    previous_ms = None
    for row in rows[first_row:]:
        p = row.packet
        if (not p or p.segment != first.packet.segment or p.index < previous_packet
                or (previous_ms is not None and row.ms <= previous_ms)
                or row.ms > unit["endMs"] + 20000):
            break
        previous_packet = p.index
        previous_ms = row.ms
        matches = list(window.finditer(p.text))
        if (len(matches) != 1 or matches[0].start(1) != pos
                or pos - len(left) < len(p.text) - len(row.text)):
            break
        shown = matches[0][1]
        if shown == word:
            if wrong is not None:
                cycles.append(dict(before=evidence(last_correct, pos, word), wrong=wrong,
                                   recovered=evidence(row, pos, word),
                                   recoveredDelayMs=row.ms - unit["endMs"],
                                   sinceFirstMs=row.ms - first.ms))
                wrong = None
            last_correct = row
        elif (not re.fullmatch(r"[一-鿿]+", shown) or NUMERALS.intersection(shown)
              or sum(a != b for a, b in zip(word, shown)) != 1):
            break
        else:
            # The strict report treats 河冲/河涌 as equivalent in this session.
            def canonical_span(text):
                return re.sub(r"河冲(?!刷|积|走|毁)", "河涌", text)[pos:pos + len(word)]
            if river_alias and canonical_span(first.packet.text) == canonical_span(p.text):
                break
            if wrong is None:
                wrong = evidence(row, pos, shown)
    if cycles:
        return dict(referenceId=unit["id"], referenceOffset=unit["offset"], word=word,
                    wordEndMs=unit["endMs"], speechId=first.packet.turn, packetOffset=pos,
                    left=left, right=right, first=evidence(first, pos, word),
                    firstDelayMs=first.ms - unit["endMs"], cycles=cycles)


def audit(run, delay):
    start = round(run["start"] * 1000)
    samples = run["samples"]
    if (run.get("error") or not run.get("hash") or run["hash"] != delay["audioHash"]
            or delay["input"] != "lecture-listen.json" or not samples or delay["samples"] != len(samples)
            or delay["clipStartMs"] != start or delay["clipEndMs"] != round((run["start"] + run["duration"]) * 1000)
            or any(a["time"] > b["time"] for a, b in zip(samples, samples[1:]))):
        raise ValueError("录制和延迟报告的音源、范围或采样无法核对")
    records = packets(run, start)
    result = dict(audioHash=run["hash"], scopeMs=[start, delay["clipEndMs"]],
                  evidenceKeys="sampleIndex、packetIndex 分别为原始 samples、packets 的零基下标。"
                               "采样时刻和参考词末按原声毫秒计，包时刻是录制器计时加片段起点。"
                               "字符偏移按去标点、空白并转小写后的文本计。包与可见字幕须在 ±1 秒内唯一绑定。",
                  method="从各窗严格首次命中出发，只列 20 秒窗口内同一讲话 ID、同一字位先对后错又恢复的完整采样。"
                         "要求前三字、后两字相同且位置在整句包内唯一。只认单个汉字替换，忽略标点，不推断同音。"
                         "换句、滚动出屏、歧义、数词及证据中断即停止跟踪。恢复时刻仅代表该次回到正确文字。"
                         "两窗独立计数，同一字组可有多次回改。此清单不能推算完整稳定率。")
    union = set()
    for side in SIDES:
        rows = screens(samples, side, start, records)
        by_sample = {r.index: i for i, r in enumerate(rows)}
        items = []
        for u in delay["units"]:
            hit = u[side]
            if hit.get("firstMs") is None:
                continue
            idx = hit["sampleIndex"]
            if not 0 <= idx < len(samples) or start + round(samples[idx]["time"] * 1000) != hit["firstMs"]:
                raise ValueError("严格首次命中与录制采样时间不一致")
            if idx in by_sample:
                item = examine(u, side, rows, by_sample[idx], delay["equivalentRiverSpelling"])
                if item:
                    items.append(item)
                    union.add((u["id"], u["offset"]))
        result[side] = dict(strictPaired=sum(u[side].get("firstMs") is not None for u in delay["units"]),
                            confirmedGroups=len(items), confirmedCycles=sum(len(i["cycles"]) for i in items),
                            items=items)
    result["distinctReferenceGroups"] = len(union)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("listen", type=Path, help="录制目录或该目录中的 lecture-listen.json")
    args = parser.parse_args()
    path = args.listen / "lecture-listen.json" if args.listen.is_dir() else args.listen
    if path.name != "lecture-listen.json":
        parser.error("请输入录制目录或 lecture-listen.json")
    sources = {f.name: f.read_bytes() for f in (path, path.with_name("lecture-delay.json"))}
    result = audit(json.loads(sources[path.name]), json.loads(sources["lecture-delay.json"]))
    result["inputsSha256"] = {k: hashlib.sha256(v).hexdigest() for k, v in sources.items()}
    out = path.with_name("字幕回改.json")
    with NamedTemporaryFile("w", dir=out.parent, encoding="utf-8", delete=False) as f:
        tmp = Path(f.name)
    try:
        tmp.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + "\n", encoding="utf-8")
        tmp.replace(out)
    finally:
        tmp.unlink(missing_ok=True)
    print(out, {side: result[side]["confirmedGroups"] for side in SIDES})


if __name__ == "__main__":
    main()
