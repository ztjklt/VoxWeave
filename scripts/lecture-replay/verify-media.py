"""Check a finished side-by-side video against its local replay source."""

import hashlib
import json
import math
import subprocess
import sys
from pathlib import Path

import numpy as np

RATE = 8000


def pcm(file):
    args = ["ffmpeg", "-nostdin", "-v", "error", "-xerror", "-i", str(file),
            "-map", "0:a:0", "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.check_output(args), dtype="<f4")


def match(src, film, pos):
    # Match a two-second window. AAC is lossy, so find the correlation
    # peak around the expected position instead of comparing sample hashes.
    w, pad = 2 * RATE, RATE // 8
    target = src[pos:pos+w]
    window = film[pos-pad:pos+w+pad]
    corr = np.correlate(window, target, mode="valid")
    offset = int(corr.argmax())
    actual = window[offset:offset+w]
    score = float(corr[offset] / (np.linalg.norm(target) * np.linalg.norm(actual)))
    lag = (offset - pad) * 1000 / RATE
    assert np.isfinite(score) and score > .94 and abs(lag) < 30, (pos, score, lag)
    return {"sourceOffsetSec": round(pos / RATE, 3), "correlation": round(score, 5), "offsetMs": lag}


def continuity(source, track, fade=0):
    """Compare every 100 ms including clip edges, independent of probe choice.

    Tolerate AAC losses and near-silent quantization noise, never a missing
    syllable in an otherwise well aligned track. Only historical clips have
    a deliberate 40 ms fade before the final still.
    """
    n = len(source)
    assert n and len(track) >= n - RATE // 100, (n, len(track))
    window = RATE // 10
    segments = []
    for i in range(0, n, 60 * RATE):
        j = min(n, i + 60 * RATE)
        ref = source[i:j].copy()
        if fade and j > n - fade:
            first = max(i, n - fade)
            ref[first-i:] *= (n - np.arange(first, j)) / fade
        actual = track[i:j]
        if len(actual) < len(ref):
            actual = np.pad(actual, (0, len(ref)-len(actual)))
        starts = np.arange(0, len(ref), window)
        counts = np.diff(np.r_[starts, len(ref)])
        def power(x):
            return np.add.reduceat(np.square(x, dtype=np.float64), starts) / counts
        # Floor at about -48 dBFS to avoid amplifying silence.
        segments.extend(np.sqrt(power(ref - actual) / np.maximum(power(ref), .004 ** 2)))
    err = np.asarray(segments)
    worst = int(err.argmax())
    assert np.all(np.isfinite(err)) and err[worst] < .45, (
        "音频局部缺失或有显著差异", worst / 10, float(err[worst]))
    return {"windowMs": 100, "windows": len(segments), "checkedSamples": n,
            "maxRelativeRms": round(float(err[worst]), 5),
            "p99RelativeRms": round(float(np.percentile(err, 99)), 5),
            "worstStartSec": worst / 10}


def capture_gaps(times, begin, end):
    """Intersect every held frame with the action, including both boundaries."""
    assert np.all(np.isfinite(times)) and np.all(np.diff(times) >= 0) and begin < end
    samples = times[(times >= begin) & (times <= end)]
    bounds = np.unique(np.r_[begin, samples, end])
    gaps = np.diff(bounds) * 1000
    worst = int(np.argmax(gaps))
    return {
        "frames": len(samples), "medianMs": round(float(np.median(gaps))),
        "p95Ms": round(float(np.percentile(gaps, 95))),
        "maxMs": round(float(gaps[worst])),
        "longestGapStart": round(float(bounds[worst]), 3),
        "longestGapEnd": round(float(bounds[worst+1]), 3),
    }


def capture_intervals(folder, kind, origin):
    """Inspect the raw window captures, before the 30 fps export repeats frames.

    Timestamps are interpolated on the same audio clock as encode.mjs.
    Limit the sample to action windows. Static holds do not need repaints.
    """
    if kind in {"lecture", "context", "shore"}:
        # The continuous run has no cut at the start of either excerpt.
        return {name: capture_intervals(folder, name, start)
                for name, start in (("loss", 374), ("promise", 484))}
    windows = {"loss": (19.5, 31.5), "promise": (6, 19.4)}
    begin, end = windows[kind]
    clock = np.asarray(json.loads((folder / "host.json").read_text())["clock"])
    result = {"begin": begin, "end": end}
    for side in ("host", "screen"):
        lines = (folder / side / "frames.tsv").read_text().splitlines()
        stamps = [float(line.split("\t")[0]) for line in lines]
        times = np.interp(stamps, clock[:, 0], clock[:, 1]) / 1000 - origin
        result[side] = capture_gaps(times, begin, end)
        assert result[side]["frames"] > 0, (side, "动作窗口无采样", begin, end)
    return result


def verify(folder):
    source = folder / "source.mp3"
    movie = folder / "pair.mp4"
    clip = json.loads((folder / "clip.json").read_text())
    run = json.loads((folder / "run.json").read_text())
    assert not run["errors"]
    assert clip["hash"] == run["hash"] == hashlib.sha256(source.read_bytes()).hexdigest()
    assert clip["from"] == run["from"] and clip["finish"] == run["finish"]
    assert clip["spokenUntil"] == run.get("spokenUntil", clip["finish"])
    streams = json.loads(subprocess.check_output([
        "ffprobe", "-v", "error", "-show_streams", "-of", "json", str(movie)
    ]))["streams"]
    video, sound = streams
    assert video["codec_name"] == "h264" and video["r_frame_rate"] == "30/1"
    assert (video["width"], video["height"]) == (2824, 976)
    assert sound["codec_name"] == "aac"
    assert float(video["start_time"]) == float(sound["start_time"]) == 0
    duration = clip["finish"] - clip["from"]
    assert abs(float(sound["duration"]) - duration) < .034
    assert abs(float(video["duration"]) - duration) < .034
    frames = math.ceil(duration * clip["hz"] - 1e-6)
    assert int(video["nb_frames"]) == frames
    voice = clip["spokenUntil"] - clip["from"]
    original = pcm(source)[round(clip["from"] * RATE):round(clip["spokenUntil"] * RATE)]
    track = pcm(movie)
    # Pick high-energy samples near the beginning, middle and end so that
    # a quiet interval in a speech cannot look like an exact match.
    starts = np.arange(RATE // 4, len(original) - 2 * RATE, RATE // 2)
    matches = []
    for group in np.array_split(starts, 5):
        pos = max(group, key=lambda i: np.linalg.norm(original[i:i+2*RATE]))
        matches.append(match(original, track, pos))
    if duration - voice > .2:
        assert np.max(np.abs(track[round((voice+.12)*RATE):])) < .001
    result = {"duration": round(duration, 3), "frames": frames,
              "spokenSeconds": round(voice, 3), "probes": matches}
    fade = round(.04 * RATE) if duration > voice and not run.get("listen") else 0
    result["continuity"] = continuity(original, track, fade)
    if run.get("mac"):
        result["capture"] = capture_intervals(folder, run["kind"], run["from"])
    (folder / "音画核对.json").write_text(json.dumps(result, indent=2)+"\n")
    print(folder.name, frames, "frames, min correlation", min(v["correlation"] for v in matches),
          "max audio offset ms", max(abs(v["offsetMs"]) for v in matches))


if __name__ == "__main__":
    for path in sys.argv[1:]:
        verify(Path(path))
