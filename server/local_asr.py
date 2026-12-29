"""One session per child process. PCM and speaker embeddings remain in memory."""
import base64
import json
import re
import sys
import os
import platform
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
import numpy as np
from faster_whisper import WhisperModel
from opencc import OpenCC

class SessionWhisper(WhisperModel):
    """One serial decoder. Only a short MPS draft may omit trailing padding."""
    draft_columns = 3000
    fixed_size = False
    background_review = False
    retry_full = False

    def draft_result(self, text, samples):
        self.retry_full = (suspect_caption(text) or unreliable_draft(text, samples) or looping_decode(text, samples)
                           or draft_credit_tail(text))
        # Keep the last readable line. The next pass has more audio;
        # never block an incoming final to re-run this same partial.
        return '' if self.retry_full else text

    def encode(self, features):
        # Every compact shape still leaves ten or more seconds of silence.
        # Never crop an unrecognised frontend or a final.
        if self.draft_columns < 3000 and features.shape == (128, 3000):
            features = np.ascontiguousarray(features[:, :self.draft_columns])
        return super().encode(features)

    def read_turn(self, audio, mode, hints, mps):
        # The dedicated CPU worker re-listens to much longer spans. A single
        # path here keeps the next review from queuing behind the previous one.
        beam = 2 if mps and mode == 'final' else 3
        if mode == 'draft' or (mode == 'review' and self.background_review):
            beam = 1

        def read():
            region, _ = self.transcribe(
                audio, language='zh', beam_size=beam, temperature=0,
                # A boilerplate prompt is itself a possible continuation
                # ("简体中文") at a pause. The locale is already explicit and
                # OpenCC normalises the decoded characters for both paths.
                initial_prompt=(hints or None) if mode == 'draft' else initial_prompt(hints),
                condition_on_previous_text=False, without_timestamps=True,
                no_speech_threshold=.55, repetition_penalty=1.05)
            kept = [s for s in region if s.avg_logprob > -1.25]
            self.needs_retry = mode == 'final' and low_confidence(kept)
            return ''.join(s.text for s in kept).strip()

        use_full = self.retry_full
        self.retry_full = False
        if use_full or not (mps and mode == 'draft' and not self.fixed_size and len(audio) <= 14 * 16000):
            return read()
        # Medium-length phrases dominate a live talk. A 20 s buffer
        # avoids processing 400 more silent columns on each partial
        # without shortening any audio or changing the final pass.
        self.draft_columns = 1500 if len(audio) <= 56000 else 2000 if len(audio) <= 160000 else 2400
        try:
            return read()
        except (ValueError, RuntimeError):
            # Some installed runtimes require the original 30 s shape.
            # Retry this same PCM and remember the fallback for the session.
            self.fixed_size = True
        finally:
            self.draft_columns = 3000
        return read()


def looping_decode(text, samples):
    """Flag sustained decoder loops, never a single repeated word or a short count."""
    line = re.sub(r'[\W_]+', '', unicodedata.normalize('NFKC', text).casefold())
    n = len(line)
    if n < 18:
        return False
    # Do not interpret ordinary repetition as an error. Measure the length
    # of a contiguous periodic span rather than occurrences across a talk.
    dense = len(re.findall(r'[一-龥]', line)) > samples * 8 / 16000 + 6
    for step in range(1, min(24, n // 3) + 1):
        span = 0
        for i in range(step, n):
            span = span + 1 if line[i] == line[i-step] else 0
            if span and span + step >= max(18, step * 3, n * .65):
                if dense or (span + step >= 48 and span >= step * 6):
                    return True
    return False


def review_loop(engine, audio, simplify, text):
    """Preserve the first hypothesis and keep any alternate off the canvas."""
    try:
        region, _ = engine.transcribe(
            audio, language='zh', beam_size=2, temperature=0, initial_prompt=None,
            condition_on_previous_text=False, without_timestamps=False,
            no_speech_threshold=.45, repetition_penalty=1.2)
        other = simplify.convert(''.join(s.text for s in region if s.avg_logprob > -1)).strip()
        if (meaningful(other) and not suspect_caption(other) and not unreliable_draft(other, len(audio))
                and not looping_decode(other, len(audio)) and text != other):
            return text + '\n' + other
    except (RuntimeError, ValueError):
        pass
    return text


def unreliable_draft(text, samples):
    # Incomplete counts can trigger decoder loops, e.g. a single Chinese
    # numeral repeated dozens of times. Retain the last readable preview.
    compact = re.sub(r'[\W_]+', '', text)
    return (len(re.findall(r'[一-龥]', compact)) > 9 * samples / 16000 + 8 or
            bool(re.search(r'([一-龥])\1{6,}|([一-龥]{4,18})\2{2,}', compact)))


def draft_credit_tail(text):
    # A partial pass sometimes appends a credit and a spaced byline to
    # otherwise valid speech. Hold the previous preview for one decode.
    # Never remove a substring from a final or from a re-listen.
    return bool(re.search(r'中文字幕志愿者[\s：:]+[一-龥]{2,4}[。.]?\s*$', text))


def active_voice_blocks(audio):
    """Count 100 ms blocks for an already transcribed turn, not microphone VAD."""
    frames = len(audio) // 1600
    if not frames:
        return 0
    blocks = audio[:frames * 1600].reshape(-1, 1600)
    power = np.mean(blocks ** 2, axis=1)
    threshold = (280 / 32768) ** 2
    # Many far-field voices sit below the absolute onset threshold. Use the
    # lower decile as a local floor only for sustained, modulated recordings.
    # Leave the padding check unchanged for brief replies or steady room tone.
    if frames >= 20:
        low, high = np.percentile(power, [10, 90])
        if high > 3.5 * low and low > 0:
            threshold = min(threshold, max((100 / 32768) ** 2, low * 2.25))
    return int(np.count_nonzero(power > threshold))


class Speakers:
    def __init__(self, path):
        import sherpa_onnx as so
        self.encoder = so.SpeakerEmbeddingExtractor(so.SpeakerEmbeddingExtractorConfig(
            model=path, num_threads=2, debug=False, provider='cpu'))
        self.centers = []
        self.pending = []
        self.stable = set()

    def embedding(self, audio):
        if len(audio) < 16000:
            return None
        stream = self.encoder.create_stream()
        stream.accept_waveform(sample_rate=16000, waveform=audio)
        stream.input_finished()
        if not self.encoder.is_ready(stream):
            return None
        vector = np.array(self.encoder.compute(stream))
        norm = np.linalg.norm(vector)
        return vector / norm if np.isfinite(norm) and norm > 1e-9 else None

    def end_similarity(self, audio):
        # Compare two disjoint 2.4s windows only on longer turns, and require
        # at least 1.2s above the segmenter's energy floor in each. This is a
        # review hint, not a boundary estimate or separation of overlapping voices.
        if len(audio) < 5 * 16000:
            return None

        def edge(part, trailing):
            # A turn can include release silence or a brief inhalation.
            # Use disjoint windows. Never cross the midpoint or use a
            # shorter active duration to force a match.
            for offset in range(0, len(part) - 38400 + 1, 1600):
                start = len(part) - offset - 38400 if trailing else offset
                window = part[start:start + 38400]
                if active_voice_blocks(window) >= 12:
                    return window
            return None

        half = len(audio) // 2
        windows = (edge(audio[:half], False), edge(audio[-half:], True))
        if any(part is None for part in windows):
            return None
        first, last = (self.embedding(part) for part in windows)
        if first is None or last is None:
            return None
        return float(np.dot(first, last))

    def different_ends(self, audio):
        score = self.end_similarity(audio)
        return score is not None and score < .25

    def analyze(self, audio):
        # Read only this turn's samples. In particular, never change the
        # roster while the recognizer is deciding whether to keep the text.
        # VAD adds up to 300 ms of pre-roll and 400 ms of trailing
        # silence. A brief "对" can otherwise look long enough to enroll.
        frames = len(audio) // 1600
        if frames < 10:
            return None, 'short'
        if active_voice_blocks(audio) < 6:
            return None, 'short'
        # Optional speaker analysis must not discard a successful transcript
        # if a short-window embedding cannot be computed.
        try:
            vector = self.embedding(audio)
            ends = self.end_similarity(audio) if vector is not None else None
        except (RuntimeError, ValueError):
            return None, 'uncertain'
        if vector is None:
            return None, 'short' if len(audio) < 16000 else 'uncertain'
        # Keep the existing enrollment and identity thresholds. A suspected
        # switch deserves a manual check before either voice is enrolled.
        if ends is not None and ends < .25:
            return None, 'change'
        return vector, None, ends

    def distinct_return(self, vector, ends, nearest, score):
        # A close match can be a second, similar-sounding voice. Require
        # two long turns with compatible ends and at least one strong
        # within-turn match. Only the audio from this session is used.
        if ends is None or ends < .38 or not .38 <= score < .66:
            return None
        for _, previous, other, previous_quality in self.pending:
            # Match by the normal confidence threshold plus a full
            # uncertainty band (.52 - .38), clear of the competing voice.
            if previous != nearest or float(other @ vector) < max(.66, score + .14):
                continue
            if max(ends, previous_quality) < .52:
                continue
            self.pending = [t for t in self.pending if t[1] != nearest]
            if len(self.centers) >= 6:
                return None, 'uncertain'
            seed = vector + other
            self.centers.append(seed / max(1e-9, np.linalg.norm(seed)))
            return len(self.centers), None
        # Allow two rounds of six subsequent accepted turns to return.
        # For a voice heard only once, a marginal advantage over the
        # match threshold cannot offset equally weak within-turn evidence.
        self.pending.append((13, nearest, vector, ends))
        if score < .52 or (nearest not in self.stable and score - .52 < .52 - ends):
            return nearest + 1, 'uncertain'
        return None

    def enroll(self, analysis, sample_count):
        # Only an accepted turn can change this short-lived, in-memory
        # record. The parallel analysis worker never touches the roster.
        self.pending = [(ttl - 1, k, v, q) for ttl, k, v, q in getattr(self, 'pending', []) if ttl > 1]
        self.stable = getattr(self, 'stable', set())
        vector, reason, *quality = analysis
        if vector is None:
            return None, reason
        if not self.centers:
            self.centers.append(vector)
            return 1, None
        scores = np.dot(self.centers, vector)
        k = int(scores.argmax())
        if quality and sample_count >= 5 * 16000:
            decision = self.distinct_return(vector, quality[0], k, scores[k])
            if decision is not None:
                return decision
        if scores[k] < .38:
            if len(self.centers) >= 6 or sample_count < 24000:
                return None, 'short' if sample_count < 24000 else 'uncertain'
            self.centers.append(vector)
            return len(self.centers), None
        if scores[k] >= .52:
            self.stable.add(k)
            mean = .8 * self.centers[k] + .2 * vector
            self.centers[k] = mean / max(1e-9, np.linalg.norm(mean))
        return k + 1, 'uncertain' if scores[k] < .52 else None

    def match(self, audio):
        return self.enroll(self.analyze(audio), len(audio))

# 24 kHz -> 16 kHz, low pass before decimation.
taps = np.arange(-48, 49)
filt = np.sinc(taps * .31) * np.hamming(97)
filt = (filt * (2 / filt.sum())).astype(np.float32)

def convert(raw):
    pcm = np.frombuffer(raw, dtype='<i2')
    up = np.zeros(len(pcm)*2, dtype=np.float32)
    up[::2] = pcm.astype(np.float32) / 32768
    return np.convolve(up, filt, 'same')[::3].copy()

def send(data):
    print(json.dumps(data, ensure_ascii=False), flush=True)

# hints can be a plain term list (legacy) or a full decoding prompt carrying
# public finalized context. Do not duplicate the fixed prefix on a full prompt.
def initial_prompt(hints):
    text = (hints or '').strip()
    if not text:
        return '以下是普通话访谈，使用简体中文。'
    return text if text.startswith('以下是普通话访谈') else '以下是普通话访谈，使用简体中文。涉及：' + text

# Some interludes decode to stock subtitle credits. Check a whole-line
# signature only. Preserve the original as a draft if the retry disagrees.
def suspect_caption(text):
    letters = re.sub(r'[\W_]+', '', text)
    return bool(re.fullmatch(
        r'(?:请不吝点赞订阅(?:转发)?(?:(?:打赏支持)?明镜与点点?栏目)?|'
        r'请订阅订阅(?:明镜与点点?栏目|评论请订阅订阅(?:评论)?)|'
        r'(?:中文|文)?字幕志愿者(?:[一-龥]{2,5})?|字幕由Amaraorg社区提供|优优独播剧场(?:YoYoTelevisionSeriesExclusive)?)+',
        letters, flags=re.I))

# Keep short answers such as "A." and "7%", but not a stray character
# embedded in a run of corrupt symbols. Preserve the recognizer's wording.
def meaningful(text):
    if re.search(r'[\u3400-\u4dbf\u4e00-\u9fff]|[^\W_]{2}', text):
        return True
    answer = text.strip(' \t\r\n.,!?，。！？、…')
    if len(answer) == 1 and answer.isalpha():
        return True
    return bool(re.fullmatch(r'[+−-]?\d+(?:[.．]\d+)?\s*[%％‰]?', answer))

def low_confidence(segments):
    if not segments:
        return False
    weights = [max(1, len(s.text or '')) for s in segments]
    avg = sum(s.avg_logprob * w for s, w in zip(segments, weights)) / sum(weights)
    return avg < -.85

def recheck(engine, audio, simplify, original, hints='', retry=False):
    caption = suspect_caption(original)
    if not caption and not retry:
        return original, None, None
    try:
        region, _ = engine.transcribe(audio, language='zh', beam_size=5 if retry else 1, temperature=0,
            initial_prompt=initial_prompt('' if caption else hints),
            condition_on_previous_text=False, without_timestamps=False, no_speech_threshold=.45,
            repetition_penalty=1.12)
        recovered = simplify.convert(''.join(s.text for s in region if s.avg_logprob > -1)).strip()
        if not meaningful(recovered) or suspect_caption(recovered):
            return ('', original, None) if caption else (original, None, None)
        if caption:
            return '', recovered, None
        # A low-confidence retry becomes a reviewable suggestion with the
        # original decoding kept as "heard", never a silent overwrite.
        if recovered != original:
            # A second decode cannot override a disputed amount, negation
            # or privacy request, even if it has better likelihood.
            if protected_tokens(original) != protected_tokens(recovered):
                return '', original + '\n' + recovered, None
            return recovered, None, original
    except (RuntimeError, ValueError):
        pass
    return ('' if caption else original), (original if caption else None), None


def matching_start(seen, heard):
    if heard.startswith(seen[:5]):
        return True
    # Whisper can elide a spoken filler immediately after a reporting
    # verb in one pass. Only align across that gap if the speaker cue
    # and a long stretch on its far side are identical. Never insert
    # words from the draft or bridge a change in polarity or quantity.
    lead = re.match(r'^[一-龥]{1,3}?(?:说|讲|表示|认为|觉得|提到)', seen)
    if not lead or not heard.startswith(lead.group()):
        return False
    a, b = seen[lead.end():], heard[lead.end():]
    if a.startswith('就是') == b.startswith('就是'):
        return False
    a, b = a.removeprefix('就是'), b.removeprefix('就是')
    if len(a) < 10 or a[:10] != b[:10]:
        return False
    aligned = SequenceMatcher(None, a, b, autojunk=False)
    for op, i, j, k, l in aligned.get_opcodes():
        if op != 'equal' and i < len(a) and k < len(b) and re.search(
                r'不|没|未|无|别|非|否|撤|错|假|如|约|[\d零〇一二两三四五六七八九十百千万亿]', a[i:j] + b[k:l]):
            return False
    return True


def recover_prefix(engine, audio, simplify, text, witness):
    """Music or a change of voice can erase everything after an opening.
    Only accept words heard again in a fresh, unprompted decode of this PCM.
    """
    if not witness or len(audio) < 6 * 16000:
        return text
    def compact(s):
        return re.sub(r'[\W_]+', '', s)
    prefix, seen = compact(text), compact(witness)
    if not (1 <= len(prefix) <= 7 and len(seen) >= max(14, 3 * len(prefix))
            and seen.startswith(prefix) and not suspect_caption(text)):
        return text
    try:
        # Replaying the identical musical onset often yields the identical
        # few words. Shift the start, never the end. Keep the original
        # prefix only when the retry begins exactly at the witnessed join.
        region, _ = engine.transcribe(
            audio[14400:], language='zh', beam_size=1, temperature=0, condition_on_previous_text=False,
            without_timestamps=True, no_speech_threshold=.5, repetition_penalty=1.08)
        retry = simplify.convert(''.join(s.text for s in region if s.avg_logprob > -1)).strip()
        words = compact(retry)
        if not words or suspect_caption(retry) or unreliable_draft(retry, len(audio)):
            return text
        tail = seen[len(prefix):]
        if words.startswith(prefix):
            candidate, rest = retry, words[len(prefix):]
        elif (re.search(r'[。！？，.!?,]$', text) and matching_start(tail, words)
              and not re.search(r'不|没|未|否|撤|错|如果|假如', prefix)):
            candidate, rest = text + retry, words
        else:
            return text
        # A punctuation-insensitive alignment alone confuses signed values
        # with unsigned ones and 3.6 with 36. The short-prefix recovery
        # needs the same protection as a full re-listen, including a
        # correction or a request not to share in either reading.
        if protected_tokens(witness) != protected_tokens(candidate):
            return text
        agreement = SequenceMatcher(None, tail, rest, autojunk=False)
        if sum(block.size for block in agreement.get_matching_blocks()) >= max(9, .68 * len(tail)):
            return candidate
    except (ValueError, RuntimeError):
        pass
    return text

_protected = re.compile(
    r'不要公开|不能公开|不要上屏|别上屏|别公开|不公开|不可|禁止|保密|私密|隐私|撤回|撤销|取消|收回|更正|改口|说错|别发|口误|'
    r'仅供内部|私下说|请勿|机密|不外传|密码|密钥|身份证|(?:不要|别)(?:展示|记录|投屏|上传)|'
    r'尚未|没有|未曾|不要|不是|不再|不|未|无|没|勿|别|否|并非|如果|假设|大约|约|'
    r'(?:人民币|美元|港币|[$¥€£])?[+\-−负]?(?:\d+(?:,\d{3})*(?:\.\d+)?|'
    r'[零〇一二两三四五六七八九十百千万亿]+(?:点[零〇一二三四五六七八九]+)?)'
    r'(?:[十百千万亿]+)?(?:个百分点|百分比|%|‰|人民币|美元|港元|欧元|日元|块钱|元|块|万元|'
    r'小时|分钟|秒钟|点|分|秒|年|月|日|天|公里|厘米|千米|米|亩|公斤|千克|克|吨|人|位|个|次|倍)?')


def protected_tokens(text):
    # Read signs, units and decimal separators before stripping punctuation.
    return _protected.findall(re.sub(r'\s+', '', unicodedata.normalize('NFKC', text)))


def recheck_name(engine, audio, simplify, text):
    """A rare, explicit naming sentence may be sensitive to leading padding.

    Find the first sustained attack. Retain nearly 100 ms of pre-roll on
    either side of the 10 ms bin uncertainty. A correction requires two
    identical whole-utterance decodes and may only change one interior
    character in the name. A differing number or qualifier vetoes it.
    """
    if not 2 * 16000 <= len(audio) <= 8 * 16000 or protected_tokens(text):
        return text
    name = re.search(r'(?:词|名称|名字|术语|概念|说法)[，,：:\s]*(?:叫做?|称为|称作)'
                     r'[“「"]?([一-龥]{4,14})[”」"]?[。！.!]?$', text)
    if not name:
        return text
    energy = np.mean(audio[:16000].reshape(100, 160) ** 2, axis=1)
    threshold = np.sort(energy)[90] / 10
    if threshold < (280 / 32768) ** 2:
        return text
    onsets = np.flatnonzero((energy[:-1] >= threshold) & (energy[1:] >= threshold))
    if not len(onsets) or not 11 <= onsets[0] <= 40:
        return text
    candidate = None
    try:
        for lead in (10, 9):
            shifted = audio[(onsets[0] - lead) * 160:]
            segments, _ = engine.transcribe(
                shifted, language='zh', beam_size=2, temperature=0,
                initial_prompt='以下是普通话访谈，使用简体中文。',
                condition_on_previous_text=False, without_timestamps=True,
                no_speech_threshold=.55, repetition_penalty=1.05)
            parts = list(segments)
            if not parts or any(p.avg_logprob <= -.55 or p.no_speech_prob >= .55 for p in parts):
                return text
            alt = simplify.convert(''.join(p.text for p in parts)).strip()
            if (len(alt) != len(text) or alt == text or protected_tokens(alt)
                    or (candidate is not None and alt != candidate)):
                return text
            changes = [i for i, (a, b) in enumerate(zip(text, alt)) if a != b]
            if (len(changes) != 1 or not name.start(1) < changes[0] < name.end(1) - 1
                    or not re.fullmatch('[一-龥]', alt[changes[0]])):
                return text
            candidate = alt
    except (ValueError, RuntimeError):
        return text
    return candidate


def recover_gap(engine, audio, simplify, text, witness, mps, review_only=False):
    """One independent pass for a missing final or a dropped opening.

    A preview may request a re-listen but never supplies output tokens. In
    particular keep the normal confidence filter and never stitch two reads.
    """
    if not witness or len(audio) < 6 * 16000 or suspect_caption(text):
        return text, None

    def compact(s):
        return re.sub(r'[\W_]+', '', s).casefold()

    seen, saved = compact(witness), compact(text)
    if len(seen) < 14 or suspect_caption(witness) or unreliable_draft(witness, len(audio)):
        return text, None
    if saved:
        # A different spelling or a normal trailing completion is not a gap.
        # Require a long, *exact* interior match to the final's opening.
        if len(saved) < 12 or seen.find(saved[:10]) < 5:
            return text, None
    try:
        regions, _ = engine.transcribe(
            audio, language='zh', beam_size=2 if mps else 3, temperature=0,
            condition_on_previous_text=False, without_timestamps=False,
            no_speech_threshold=.55, repetition_penalty=1.05)
        parts = list(regions)
        if not parts or any(p.avg_logprob <= -1 or p.no_speech_prob >= .55 for p in parts):
            return text, None
        retry = simplify.convert(''.join(p.text for p in parts)).strip()
    except (ValueError, RuntimeError):
        return text, None
    words = compact(retry)
    if len(words) < 14 or unreliable_draft(retry, len(audio)) or suspect_caption(retry):
        return text, None
    if saved:
        # A successful final is authoritative. Only restore a prefix if the
        # retry independently retains the entire already published wording.
        if not words.endswith(saved) or len(words) < len(saved) + 5:
            return text, None
    match = SequenceMatcher(None, seen, words, autojunk=False)
    blocks = match.get_matching_blocks()
    overlap = sum(b.size for b in blocks)
    # A mismatched quantity, negation or withdrawal must never replace the
    # original. Keep useful but inconclusive retries in speaker review only.
    agree = (overlap >= max(12, .75 * len(seen), .58 * len(words))
             and blocks[0].a <= 3 and blocks[0].b <= 3
             and protected_tokens(witness) == protected_tokens(retry))
    if saved:
        original_values = protected_tokens(text)
        if original_values and protected_tokens(retry)[-len(original_values):] != original_values:
            agree = False
    for op, i, j, k, end in match.get_opcodes():
        if op != 'equal' and (protected_tokens(seen[i:j]) or protected_tokens(words[k:end])):
            agree = False
    if review_only or not agree:
        # Neither side of a contested reading belongs on the projector.
        return '', (text + '\n' + retry if text else retry)
    return retry, None


if __name__ == '__main__':
    # The parent reads UTF-8 JSON lines, including from a Windows GUI launch.
    for stream in (sys.stdin, sys.stdout):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(encoding='utf-8')
    is_mps = os.environ.get('FORMA_ASR_DEVICE','mps' if platform.system()=='Darwin' and platform.machine()=='arm64' else 'cpu') == 'mps'
    background = not is_mps and os.environ.get('ZHIYU_REVIEW_CPU') == '1'
    if background:
        try:
            os.nice(3)
        except OSError:
            pass
    engine = SessionWhisper(sys.argv[1], device='mps' if is_mps else 'cpu', cpu_threads=4 if background else 6,
                          compute_type='float16' if is_mps else 'int8', local_files_only=True)
    engine.background_review = background
    speakers = Speakers(sys.argv[2]) if len(sys.argv) > 2 else None
    # Only overlap the CPU speaker model with a GPU transcription. The
    # same encoder processes at most one turn at a time. CPU-only systems
    # retain the sequential path, as do drafts and longer re-listens.
    pool = ThreadPoolExecutor(max_workers=1) if is_mps and speakers else None
    simplify = OpenCC('t2s')
    send({'ready':True})
    for line in sys.stdin:
        request = json.loads(line)
        audio = convert(base64.b64decode(request['audio']))
        if len(audio) < 6400:
            send({'text':''})
            continue
        mode = request.get('mode', 'final')
        # At five seconds we also check both ends for a speaker change.
        # Short turns do not justify the extra scheduling overhead.
        analysis = None
        if pool and mode == 'final' and len(audio) >= 5 * 16000:
            analysis = pool.submit(speakers.analyze, audio)
        hints = request.get('hints', '')
        text = simplify.convert(engine.read_turn(audio, mode, hints, is_mps))
        if not meaningful(text):
            text = ''
        tentative = None
        gap_review = None
        gap_restored = False
        heard = None
        if mode == 'final' and looping_decode(text, len(audio)):
            tentative, text = review_loop(engine, audio, simplify, text), ''
        elif mode == 'final':
            decoded = text
            text = recover_prefix(engine, audio, simplify, text, request.get('witness'))
            first = text
            evidence = request.get('gapEvidence') or {}
            text, gap_review = recover_gap(engine, audio, simplify, text, evidence.get('text'), is_mps,
                                           evidence.get('reviewOnly', False))
            gap_restored = bool(text and text != first)
            # A failed gap recovery is speaker-only. Do not run another
            # automatic pass on that hold or on a restored prefix.
            retry = engine.needs_retry and bool(text) and text == decoded and not gap_review
            text, tentative, heard = recheck(engine, audio, simplify, text, hints, retry)
            if retry and not text and tentative and not suspect_caption(decoded):
                gap_review, tentative = tentative, None
            if is_mps and initial_prompt(hints) == initial_prompt('') and not gap_restored and text and not heard:
                checked = recheck_name(engine, audio, simplify, text)
                if checked != text:
                    heard, text = text, checked
        elif mode == 'draft':
            text = engine.draft_result(text, len(audio))
        elif suspect_caption(text) or looping_decode(text, len(audio)):
            text = ''
        # A second decode must go through the same publication check.
        if text and looping_decode(text, len(audio)):
            tentative, text, heard = '\n'.join(x for x in (heard, text) if x), '', None
        message = {'text': text, 'speaker': None}
        if heard:
            message['heard'] = heard
        if tentative:
            message['uncertainText'] = tentative
        elif gap_review:
            message['gapReview'] = gap_review
        elif gap_restored and text:
            message['gapRestored'] = True
        result = analysis.result() if analysis is not None else None
        if mode == 'final' and text and speakers:
            message['speaker'], reason = (speakers.enroll(result, len(audio))
                                          if result is not None else speakers.match(audio))
            if reason:
                message['speakerReview'] = reason
        send(message)
    if pool is not None:
        pool.shutdown()
