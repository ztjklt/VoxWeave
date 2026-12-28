"""Verify the final movie's narration against the source audio on its own clock."""
import json
import os
from pathlib import Path
import subprocess
import sys

import numpy as np

source = Path('output/盲测原声/整场复测/final/blind/source.webm')
edition = os.environ.get('ZHIYU_BUILD_EDITION') or '随讲成画·复测'
assert Path(edition).name == edition and edition not in ('.','..')
rendered = Path('release')/edition/'林亦原声·全程实时画布.mp4'
host = Path(sys.argv[1])
clock = json.loads((host/'capture.json').read_text())
metadata = json.loads(subprocess.check_output([
    'ffprobe','-v','error','-show_entries',
    'stream=codec_name,codec_type,width,height,duration,nb_frames,start_time,avg_frame_rate',
    '-of','json',rendered,
]))['streams']
v, a = [next(t for t in metadata if t['codec_type']==kind) for kind in ['video','audio']]
assert (v['width'],v['height'])==(1440,900)
assert int(v['nb_frames'])==clock['period']
assert v['avg_frame_rate']=='30/1'
assert abs(float(a['duration'])-float(v['duration']))<0.05
assert abs(float(v['start_time'])-float(a['start_time']))<0.02

rate=8000
def audio(path):
    data=subprocess.check_output([
        'ffmpeg','-nostdin','-v','error','-xerror','-i',path,'-vn','-ar',str(rate),'-ac','1','-f','s16le','pipe:1'
    ])
    return np.frombuffer(data,dtype='<i2').astype(np.float32)
original=audio(source)
encoded=audio(rendered)
assert len(original)<=len(encoded)
scores=[]
for begin in range(0,len(original),rate*10):
    part=original[begin:begin+rate*10]
    test=encoded[begin:begin+len(part)]
    score=np.sum(part*test)/np.sqrt(np.sum(part**2)*np.sum(test**2))
    scores.append(float(score))
assert min(scores)>.94, min(scores)
result={'streams': metadata,'audioSeconds':len(original)/rate,'tenSecondWindows':len(scores),
  'minAudioCorrelation':min(scores),'meanAudioCorrelation':float(np.mean(scores))}
(host/'sound-check.json').write_text(json.dumps(result,indent=2))
print(json.dumps(result,indent=2))
