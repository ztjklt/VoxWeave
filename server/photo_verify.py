"""Local contrastive check of named public photo thumbnails. No downloads."""
import base64
import hashlib
import json
import pathlib
import re
import sys

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


def load(home, files):
    # Hash at point of use, before deserializing any model.
    blobs = {}
    for name, size, sha in files:
        with (home / name).open('rb') as f:
            content = f.read(size + 1)
        if len(content) != size or hashlib.sha256(content).hexdigest() != sha:
            raise ValueError('model')
        blobs[name] = content
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    options.inter_op_num_threads = 1
    options.add_session_config_entry("session.intra_op.allow_spinning", "0")
    options.add_session_config_entry("session.inter_op.allow_spinning", "0")

    def model(name):
        return ort.InferenceSession(blobs.pop(name + '_model_quantized.onnx'),
                                    sess_options=options, providers=['CPUExecutionProvider'])

    words = Tokenizer.from_str(blobs.pop('tokenizer.json').decode('utf-8'))
    words.enable_padding(pad_id=49407, pad_token='<|endoftext|>')
    words.enable_truncation(max_length=77)
    return words, model('text'), model('vision')


def unit(vector):
    return vector / np.maximum(np.linalg.norm(vector, axis=-1, keepdims=True), 1e-10)


def assess(home, item):
    name = item['name']
    if not 1 <= len(item['pixels']) <= 3 or len(name) > 64 or not re.fullmatch("[a-zA-Z '-]+", name):
        raise ValueError('input')
    words, text, vision = load(home, item['files'])
    yes = [
        'a photograph showing ' + name + ' in real life',
        'a clear scenic photograph of ' + name,
        'a wide angle photograph of ' + name,
        'a full view of ' + name + ' as the main subject of the photograph',
    ]
    no = [
        'a photo of a sign or entrance board with text on it',
        'text on a commemorative plaque about ' + name,
        'a tourist posing for a picture in front of ' + name,
        'a detail of just one component of ' + name,
        'a photograph of a parking lot or a road with cars',
        'a photo of a poster, brochure or a street sign',
        'a diagram, infographic or map showing ' + name,
        'a screen capture of an app or a slide',
        'a painting, cartoon or drawing of ' + name,
        'a miniature replica or model of ' + name,
        'a portrait of a person or a group photo',
        'a close-up of a wild animal, a flower or a car',
        'a landscape photograph of another location',
        'a photo of a different object',
    ]
    ids = np.array([x.ids for x in words.encode_batch(yes + no)], dtype=np.int64)
    names = unit(text.run(None, {'input_ids': ids})[0])
    result = []
    for raw in item['pixels']:
        pixels = np.frombuffer(base64.b64decode(raw, validate=True), np.uint8).reshape(224, 224, 3)
        z = (pixels / 255. - [.48145466, .4578275, .40821073]) / [.26862954, .26130258, .27577711]
        tensor = np.transpose(z, (2, 0, 1))[None].astype(np.float32)
        image = unit(vision.run(None, {'pixel_values': tensor})[0])
        scores = (image @ names.T).ravel() * 100
        result.append(dict(photo=round(float(max(scores[:len(yes)])), 3),
                           other=round(float(max(scores[len(yes):])), 3)))
    return result


if __name__ == '__main__':
    job = json.loads(sys.stdin.buffer.read(610000))
    print(json.dumps(assess(pathlib.Path(sys.argv[1]), job), allow_nan=False))
