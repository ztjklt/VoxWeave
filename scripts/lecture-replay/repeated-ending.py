"""Read-only, supplementary screen evidence for the closing reprise of this lecture."""
import argparse
import json
from collections import defaultdict
from pathlib import Path

LEFT = "回到今天的题目"
RIGHT = "而且通过公众参与"
SIDES = ("presenter", "audience")


def norm(text):
    return "".join(c.lower() for c in text if c.isalnum())


def unique_at(text, phrase):
    pos = text.find(phrase)
    return pos if phrase and pos >= 0 and pos == text.rfind(phrase) else None


def reference(units):
    # Offsets are in normalized reference characters. Context also covers
    # many gaps left by word groups excluded from the strict delay report.
    turns = defaultdict(dict)
    starts = {}
    for u in units:
        turn, off = u["id"], u["offset"]
        starts[turn] = min(starts.get(turn, u["startMs"]), u["startMs"])
        chars = turns[turn]
        for i, c in enumerate(u["context"], max(0, off - 7)):
            if chars.setdefault(i, c) != c:
                raise ValueError("参考上下文在同一偏移冲突")
    texts = {k: "".join(chars.get(i, "\0") for i in range(max(chars) + 1)) for k, chars in turns.items()}
    anchors = [k for k, s in texts.items() if LEFT in s and RIGHT in s]
    if len(anchors) != 1:
        raise ValueError("参考文本不能唯一定位片尾")
    turn = anchors[0]
    text = texts[turn]
    lo, hi = unique_at(text, LEFT), unique_at(text, RIGHT)
    if lo is None or hi is None or hi <= lo + len(LEFT):
        raise ValueError("片尾前后锚点不唯一或倒序")
    phrase = text[lo + len(LEFT):hi]
    others = [k for k, s in texts.items() if k != turn and phrase in s]
    if ("\0" in phrase or unique_at(text, phrase) is None or len(others) != 1
            or starts[others[0]] >= starts[turn] or unique_at(texts[others[0]], phrase) is None):
        raise ValueError("未能逐字核实同一段文字在片头和片尾各出现一次")
    return turn, others[0], text, lo, hi


def positions(source, ref):
    # Allow omitted reference characters only. A character can be certified
    # only if both the leftmost and rightmost possible embeddings place it
    # at the same offset. Never fill in the omitted characters.
    def forward(s, r):
        result = []
        at = -1
        for c in s:
            at = r.find(c, at + 1)
            if at < 0:
                return None
            result.append(at)
        return result
    left = forward(source, ref)
    if left is None:
        return None
    right = [len(ref) - 1 - i for i in reversed(forward(source[::-1], ref[::-1]))]
    return [a if a == b else None for a, b in zip(left, right)]


def packet_chain(packets, ref):
    # Build in actual finalization order. Discover IDs and boundaries from
    # this recording; neither the number of ASR turns nor their IDs are fixed.
    finals, seen = [], set()
    offset = 0
    for i, event in enumerate(packets):
        item = event["item"]
        if not item.get("final"):
            continue
        key, text = item.get("id"), norm(item["final"])
        if not key or key in seen:
            raise ValueError("定稿句号缺失或重复")
        seen.add(key)
        finals.append(dict(id=key, index=i, text=text, offset=offset))
        offset += len(text)
    transcript = "".join(f["text"] for f in finals)
    a, b = unique_at(transcript, LEFT), unique_at(transcript, RIGHT)
    if a is None or b is None or b <= a:
        return {}, None, "实际定稿缺少唯一且有序的片尾前后锚点"
    mapping = positions(transcript[a:b], ref)
    if mapping is None:
        return {}, None, "锚点之间的定稿含无法保守定位的增字、异字或倒序"
    chain = {f["id"]: f for f in finals if f["offset"] < b + len(RIGHT)
             and f["offset"] + len(f["text"]) > a}
    return chain, (a, b, mapping), None


def packet_index(packets, start):
    return [(i, start + p["ms"], q["id"], norm(q.get("final") or q.get("partial") or ""))
            for i, p in enumerate(packets) if (q := p["item"]).get("id") and p.get("ms") is not None]


def screen_rows(samples, side, start, index, chain, low, high):
    rows = []
    previous = None
    for i, s in enumerate(samples):
        caption = s[side]["caption"]
        text = norm(caption)
        ms = start + round(s["time"] * 1000)
        changed = text != previous
        previous = text
        if not changed or not low <= ms <= high or len(text) < 4:
            continue
        # Timing narrows candidates; require actual screen text in an observed
        # hypothesis, unique turn identity, and a unique place in its final.
        candidates = [(j, t, key, draft) for j, t, key, draft in index
                      if abs(t - ms) <= 1000 and unique_at(draft, text) is not None]
        ids = {key for _, _, key, _ in candidates}
        if len(ids) != 1:
            continue
        key = ids.pop()
        if key not in chain:
            continue
        final = chain[key]["text"]
        at = unique_at(final, text)
        if at is None:
            continue
        supported = [c for c in candidates if (base := unique_at(final, c[3])) is not None
                     and base + c[3].index(text) == at]
        if not supported:
            continue
        packet, when, _, draft = min(supported, key=lambda v: abs(v[1] - ms))
        rows.append(dict(sampleIndex=i, sourceMs=ms, caption=caption, packetId=key,
                         packetIndex=packet, packetRecorderMs=when, packetText=draft, finalOffset=at))
    return rows


def side_evidence(rows, chain, placement, units, ref_start, side):
    report = {"strictAmbiguous": sum(u[side].get("status") == "ambiguousContext" for u in units),
              "confirmed": [], "screens": {}}
    if not placement:
        return report
    a, b, mapping = placement
    def start(row):
        return chain[row["packetId"]]["offset"] + row["finalOffset"]
    def anchor(row, word, pos):
        offset = unique_at(norm(row["caption"]), word)
        return offset is not None and start(row) + offset == pos
    left = next((r for r in rows if anchor(r, LEFT, a)), None)
    right = next((r for r in rows if left and r["sampleIndex"] >= left["sampleIndex"]
                  and anchor(r, RIGHT, b)), None)
    if not right:
        report["abstention"] = "本端未实际采到可绑定的前后锚点"
        return report
    report["anchorSamples"] = [left["sampleIndex"], right["sampleIndex"]]
    report["screens"] = {r["sampleIndex"]: r for r in (left, right)}
    claimed = set()
    for row in rows:
        if not left["sampleIndex"] <= row["sampleIndex"] <= right["sampleIndex"]:
            continue
        text = norm(row["caption"])
        t0 = start(row) - a
        # Only uniquely positioned, consecutive, visibly rendered reference
        # characters can support a word group. Packet finals alone do not count.
        local = {ref_start + mapping[t]: t - t0 for t in range(max(0, t0), min(len(mapping), t0 + len(text)))
                 if mapping[t] is not None}
        for u in units:
            off, word = u["offset"], u["reference"]
            if (off in claimed or u[side].get("status") != "ambiguousContext"
                    or not u["endMs"] <= row["sourceMs"] <= u["endMs"] + 20000):
                continue
            pos = local.get(off)
            if (pos is None or text[pos:pos + len(word)] != word
                    or any(local.get(off + j) != pos + j for j in range(len(word)))):
                continue
            claimed.add(off)
            report["confirmed"].append(dict(refOffset=off, word=word, referenceEndMs=u["endMs"],
                                             sampleIndex=row["sampleIndex"], visibleOffset=pos))
            report["screens"][row["sampleIndex"]] = row
    report["confirmed"].sort(key=lambda u: u["refOffset"])
    return report


def audit(run, delay):
    samples = run["samples"]
    start = round(run["start"] * 1000)
    finish = round((run["start"] + run["duration"]) * 1000)
    if (not run.get("hash") or run["hash"] != delay["audioHash"] or len(samples) != delay["samples"]
            or start != delay["clipStartMs"] or finish != delay["clipEndMs"] or run.get("error")):
        raise ValueError("录制与严格报告的录音、范围或采样数不一致，或录制失败")
    if (not samples or delay["input"] != "lecture-listen.json"
            or delay["observedFromMs"] != start + round(samples[0]["time"] * 1000)
            or delay["observedThroughMs"] != start + round(samples[-1]["time"] * 1000)):
        raise ValueError("严格报告的来源或实际采样首尾无法核对")
    turn, opening, text, lo, hi = reference(delay["units"])
    units = [u for u in delay["units"] if u["id"] == turn and
             lo + len(LEFT) <= u["offset"] and u["offset"] + len(u["reference"]) <= hi]
    all_turn = [u for u in delay["units"] if u["id"] == turn]
    chain, placement, reason = packet_chain(run["packets"], text[lo:hi])
    index = packet_index(run["packets"], start)
    result = {"method": "片尾局部补证。每端须先后采到两个文字锚点，每个目标字组须完整出现在该端一次采样中。"
              "在字幕变化前后各一秒内以实际句包文本核对唯一句子 ID 和定稿位置。"
              "仅列严格报告中有歧义且在参考字组结束后 0 至 20 秒内取得的证据。"
              "偏移按保留字母数字并转小写的文本计，时间为原声毫秒。仅供定位，不计算准确率或延时。",
              "audioHash": run["hash"], "openingReferenceId": opening, "endingReferenceId": turn,
              "repeat": text[lo + len(LEFT):hi], "anchors": [LEFT, RIGHT],
              "finalPackets": list(chain.values())}
    if reason:
        result["abstention"] = reason
    for side in SIDES:
        rows = screen_rows(samples, side, start, index, chain, min(u["startMs"] for u in all_turn) - 400,
                           max(u["endMs"] for u in all_turn) + 20000)
        result[side] = side_evidence(rows, chain, placement, units, lo, side)
        result[side]["confirmedCount"] = len(result[side]["confirmed"])
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("listen", type=Path, help="lecture-listen.json（旁边须有 lecture-delay.json）")
    args = parser.parse_args()
    if args.listen.name != "lecture-listen.json":
        parser.error("请输入 lecture-listen.json")
    def read(path):
        return json.loads(path.read_text(encoding="utf-8"))
    print(json.dumps(audit(read(args.listen), read(args.listen.with_name("lecture-delay.json"))),
                     ensure_ascii=False, allow_nan=False, indent=2))


if __name__ == "__main__":
    main()
