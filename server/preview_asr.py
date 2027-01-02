"""Session-bound CPU preview. No model downloads, speaker record, prompt or transcript log."""
import sys
import base64
import hashlib
import json
from pathlib import Path

def verify(model):
    if model.is_symlink() or not model.is_dir():
        raise ValueError('preview model location')
    for name, size, digest in (
        ('tokens.txt', 315894, 'f449eb28dc567533d7fa59be34e2abca8784f771850c78a47fb731a31429a1dc'),
        ('model.int8.onnx', 239233841, 'c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51')):
        file = model / name
        if file.is_symlink() or not file.is_file() or file.stat().st_size != size:
            raise ValueError('preview model size')
        check = hashlib.sha256()
        with file.open('rb') as stream:
            for buf in iter(lambda: stream.read(1024 * 1024), b''):
                check.update(buf)
        if check.hexdigest() != digest:
            raise ValueError('preview model identity')

def emit(response):
    print(json.dumps(response, ensure_ascii=False, separators=(',', ':')), flush=True)

def modulated(pcm):
    """Conservative second check on speculative audio, never on finals."""
    import numpy as np
    blocks = np.frombuffer(pcm, dtype='<i2').reshape(-1, 480).astype(np.float32)
    levels = np.std(blocks, axis=1)
    active = levels[levels >= 90]
    if active.size < 5:
        return False
    low, high = np.percentile(active, [10, 90])
    return high > 1.30 * low


def run():
    if len(sys.argv) != 2 or not sys.flags.isolated or not sys.flags.dont_write_bytecode:
        raise SystemExit(2)
    sys.stdout.reconfigure(encoding='utf-8')
    model = Path(sys.argv[1])
    verify(model)
    import sherpa_onnx as so
    from opencc import OpenCC
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from local_asr import convert, meaningful, SessionWhisper
    simplify = OpenCC('t2s')
    engine = so.OfflineRecognizer.from_sense_voice(
        model=str(model / 'model.int8.onnx'), tokens=str(model / 'tokens.txt'),
        num_threads=3, sample_rate=16000, language='zh', use_itn=True, provider='cpu')
    emit({'ready': True, 'engine': 'sense-voice'})
    serial = 0

    class Check:
        pass

    while True:
        line = sys.stdin.buffer.readline(1024100)
        if not line:
            break
        if not line.endswith(b'\n'):
            raise ValueError('preview frame')
        data = json.loads(line)
        serial += 1
        if (type(data) is not dict or set(data) != {'id', 'audio'}
                or type(data['id']) is not int or data['id'] != serial
                or not isinstance(data['audio'], str)):
            raise ValueError('preview turn')
        pcm = base64.b64decode(data.pop('audio'), validate=True)
        if not pcm or len(pcm) > 4800 * 160 or len(pcm) % 4800:
            raise ValueError('preview PCM length')
        if not modulated(pcm):
            emit({'id': serial, 'text': ''})
            del line, data, pcm
            continue
        audio = convert(pcm)
        stream = engine.create_stream()
        stream.accept_waveform(16000, audio)
        engine.decode_stream(stream)
        text = simplify.convert(stream.result.text.strip())
        clean = SessionWhisper.draft_result(Check(), text, len(audio)) if meaningful(text) else ''
        emit({'id': serial, 'text': clean})
        del line, data, pcm, audio, stream, text, clean

if __name__ == '__main__':
    run()
