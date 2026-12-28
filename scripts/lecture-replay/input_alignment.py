"""Check the audio reaching the Mac recognizer, independently of captions."""

import json
import sys
from pathlib import Path

import numpy as np

BIN_MS, PACKET_MS = 10, 100
WINDOW_PACKETS, STEP_PACKETS = 10, 5
WINDOW_MS = WINDOW_PACKETS * PACKET_MS
MAX_LAG_MS, MAX_LEAD_MS = 30000, 200


def supported_edge(source, packet):
    source = source - source.mean()
    packet = packet - packet.mean()
    scale = np.linalg.norm(source) * np.linalg.norm(packet)
    return scale > 0 and np.dot(source, packet) >= .72 * scale


def match_window(wave, sample, lower, upper):
    # Correlation of log energy is insensitive to a constant gain change.
    sample = sample - np.mean(sample)
    norm = np.linalg.norm(sample)
    length = len(sample)
    if norm < 3 * np.sqrt(length) or lower >= upper:
        return None
    window = wave[lower:upper + length - 1]
    dots = np.correlate(window, sample, mode="valid")
    sums = np.cumsum(np.r_[0., window])
    power = np.cumsum(np.r_[0., window ** 2])
    variance = power[length:] - power[:-length] - (sums[length:] - sums[:-length]) ** 2 / length
    scores = dots / (norm * np.sqrt(np.maximum(1., variance)))
    best = int(np.argmax(scores))
    quality = float(scores[best])
    scores[max(0, best - 5):best + 6] = -1
    if quality < .72 or quality < float(np.max(scores)) + .1:
        return None
    # A dropped packet can leave most of a window matching but move its
    # ending to a different source position. Check both 200 ms edges.
    segment = wave[lower + best:lower + best + length]
    for edge in (slice(0, 20), slice(-20, None)):
        if not supported_edge(segment[edge], sample[edge]):
            return None
    return best + lower, quality


def source_coverage(windows, origin_ms, finish_ms):
    gaps = []
    cursor = origin_ms
    for end in sorted(w["sourceMs"] for w in windows):
        start = end - WINDOW_MS
        if cursor < start:
            gaps.append([cursor, start])
        cursor = max(cursor, end)
    if cursor < finish_ms:
        gaps.append([cursor, finish_ms])
    duration = finish_ms - origin_ms
    missing = [end - start for start, end in gaps]
    return {
        "status": "unobserved" if not windows else ("partial" if gaps else "complete"),
        "sourceFromMs": origin_ms, "sourceUntilMs": finish_ms,
        "sourceDurationMs": duration,
        "coveredMs": duration - sum(missing),
        "firstMatchedSourceMs": min((w["sourceMs"] - WINDOW_MS for w in windows), default=None),
        "lastMatchedSourceMs": max((w["sourceMs"] for w in windows), default=None),
        "unmatchedIntervals": gaps,
        "longestUnmatchedMs": max(missing, default=0),
    }


def inspect(source, packets, clock, origin_ms):
    source = np.asarray(source, dtype=float)
    audio = np.asarray(packets, dtype=float)
    clock = np.asarray(clock, dtype=float)
    if audio.shape == (0,):
        audio = audio.reshape(0, 11)
    if (source.ndim != 1 or not len(source) or audio.ndim != 2 or audio.shape[1] != 11 or
            clock.ndim != 2 or clock.shape[1] != 2 or len(clock) < 2 or
            not all(np.isfinite(v).all() for v in (source, audio, clock)) or
            np.any(np.diff(audio[:, 0]) < 0) or np.any(np.diff(clock[:, 0]) <= 0) or
            np.any(np.diff(clock[:, 1]) < 0) or clock[-1, 1] == clock[0, 1]):
        raise ValueError("输入能量、音频包或时钟锚点无效")
    duration = len(source) * BIN_MS
    # The recording clock may include a tail. A packet arriving after
    # the last source sample can still carry real speech from the backlog.
    end = np.interp(audio[:, 0], clock[:, 0], clock[:, 1], left=np.nan, right=np.nan) - origin_ms
    endpoints = list(range(WINDOW_PACKETS - 1, len(audio), STEP_PACKETS))
    if endpoints and endpoints[-1] != len(audio) - 1:
        endpoints.append(len(audio) - 1)
    windows = []
    tested = outside_clock = outside_search = 0
    for i in endpoints:
        start = i + 1 - WINDOW_PACKETS
        if not np.isfinite(end[start:i+1]).all():
            outside_clock += 1
            continue
        chunk = audio[start:i+1, 1:].ravel()
        # Search in one pass so repeated patterns anywhere in the wider
        # interval compete with the best candidate near the arrival time.
        lower = max(0, int(np.ceil((end[i] - MAX_LAG_MS) / BIN_MS)) - len(chunk))
        upper = min(len(source), int(np.floor((end[i] + MAX_LEAD_MS) / BIN_MS))) - len(chunk) + 1
        if lower >= upper:
            outside_search += 1
            continue
        tested += 1
        aligned = match_window(source, chunk, lower, upper)
        if not aligned:
            continue
        offset, quality = aligned
        location = (offset + len(chunk)) * BIN_MS
        windows.append({"frame": i, "sourceMs": location + origin_ms,
                        "socketLagMs": round(end[i] - location),
                        "score": round(quality, 3),
                        "driftMs": location - i * PACKET_MS})
    lag = [w["socketLagMs"] for w in windows]
    jumps = []
    for a, b in zip(windows, windows[1:]):
        delta = b["driftMs"] - a["driftMs"]
        if abs(delta) >= 60:
            jumps.append([a["sourceMs"], b["sourceMs"], delta])
    finish = origin_ms + duration
    coverage = source_coverage(windows, origin_ms, finish)
    has_pair = len(windows) >= 2
    net = windows[-1]["driftMs"] - windows[0]["driftMs"] if has_pair else None
    anchored = (has_pair and windows[0]["sourceMs"] - WINDOW_MS == origin_ms
                and windows[-1]["sourceMs"] == finish)
    interior_packet_gap = any(b["frame"] - a["frame"] > WINDOW_PACKETS for a, b in zip(windows, windows[1:]))
    continuous = anchored and coverage["status"] == "complete" and not interior_packet_gap
    return {
        "tested": tested, "matched": len(windows),
        "candidateWindows": len(endpoints), "outsideClockWindows": outside_clock,
        "outsideSearchWindows": outside_search, "unmatchedTestedWindows": tested - len(windows),
        "packetsBeforeClock": int(np.sum(audio[:, 0] < clock[0, 0])),
        "packetsAfterClock": int(np.sum(audio[:, 0] > clock[-1, 0])),
        "packetsAfterSourceWithinClock": int(np.sum(end > duration)),
        "searchLagMs": [-MAX_LEAD_MS, MAX_LAG_MS], "coverage": coverage,
        "lagScope": "matchedWindowsOnly",
        "medianSocketLagMs": round(float(np.median(lag))) if lag else None,
        "p95SocketLagMs": round(float(np.percentile(lag, 95))) if lag else None,
        "netDriftMs": net if anchored else None, "matchedNetDriftMs": net,
        "continuityCoverageComplete": continuous,
        "discontinuities": len(jumps) if jumps or continuous else None,
        "intervals": jumps, "windows": windows,
        "limits": "覆盖为可信匹配窗口在原声上的并集。未覆盖区间的滞后未知。"
                  "净漂移要求首尾均有锚点；断点为已观察的漂移变化次数，覆盖不足时只能给出下限。"
                  "socketLagMs 衡量发送事件被记录的时刻，单位毫秒。",
    }


def main(file):
    run = json.loads(file.read_text())
    parent = file.parent / run["kind"]
    clock = json.loads((parent / "host.json").read_text())["clock"]
    result = inspect(run["sourceLevels"], run["inputLevels"], clock, round(1000 * run["start"]))
    (parent / "输入时钟.json").write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n")
    summary = {k: v for k, v in result.items() if k not in ("windows", "intervals", "coverage", "limits")}
    summary["coverage"] = {k: v for k, v in result["coverage"].items() if k != "unmatchedIntervals"}
    print(file.parent.name, run["kind"], summary)


if __name__ == "__main__":
    for path in sys.argv[1:]:
        main(Path(path))
