"""Build a single-file, offline player from measured service output and aligned PCM."""
import base64
import io
import json
import re
import subprocess
import sys
import wave
from pathlib import Path

from measure import decipher, out, summary


def encode(start, end, duration):
    original = "output/原声随讲复测/复录/source.mp3"
    pcm = subprocess.check_output(["ffmpeg", "-loglevel", "error", "-i", original,
                                   "-ss", str(start), "-to", str(end), "-ac", "1",
                                   "-ar", "24000", "-f", "s16le", "pipe:1"])
    assert len(pcm) == round((end-start)*10)*4800
    buf = io.BytesIO()
    with wave.open(buf, "wb") as audio:
        audio.setparams((1, 2, 24000, 0, "NONE", "NONE"))
        audio.writeframes(pcm)
        audio.writeframes(bytes(max(0, (duration+800)*48 - len(pcm))))
    return base64.b64encode(buf.getvalue()).decode()


def live(run):
    stream = []
    for e in run["events"]:
        s = e["item"]
        final = "final" in s
        if final or "partial" in s:
            stream.append([e["ms"], s["id"], s["final" if final else "partial"], final])
    return stream


def build(left, right, clips, file):
    all_runs, entries = [[], []], []
    for name, title in clips:
        a, b = [json.loads((out/f"{label}-{name}.json").read_text()) for label in (left, right)]
        assert all(a[k]==b[k] for k in ("audioHash","provider","terms","start","end","total"))
        views = [decipher(r) for r in (a,b)]
        assert views[0]["starts"]==views[1]["starts"]
        for run, collection in zip(views, all_runs):
            collection.append(run)
        streams = [live(r) for r in (a,b)]
        data = encode(a["start"],a["end"],max(s[-1][0] for s in streams))
        entries.append(dict(title=title, start=a["start"], duration=a["total"]/10,
                            streams=streams, audio=data, stat=[summary([r]) for r in views]))
    controlled = json.loads((out/"等时调度模拟.json").read_text())
    result = dict(clips=entries, stats=[summary(r) for r in all_runs], names=a["terms"], controlled=controlled,
                  same=all(a["final"]==b["final"] for a,b in zip(*all_runs)))
    template = Path(__file__).with_name("player.html").read_text()
    payload = json.dumps(result,ensure_ascii=False,separators=(",", ":")).replace("<","\\u003c")
    with file.open("x") as f:
        f.write(template.replace("__LOCAL_MEASUREMENTS__",payload))
    print(file,file.stat().st_size)


if __name__ == "__main__":
    old, new, *name = sys.argv[1:]
    assert all(re.fullmatch("[a-zA-Z0-9_-]+", s) for s in (old,new))
    build(old,new,[("opening","东山口"), ("wetland","湿地"), ("university","中山大学"),
                   ("long","连续长句")],out/((name[0] if name else "本机听写对照")+".html"))
