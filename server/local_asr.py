"""One session per child process. PCM and speaker embeddings remain in memory."""
import base64
import copy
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

FINAL_FLOOR = -1.25


class SessionWhisper(WhisperModel):
    """One serial decoder. Only previews and private short reviews may omit padding."""
    draft_columns = 3000
    fixed_size = False
    background_review = False
    short_window = False
    retry_full = False

    # Only look for a second language when the first hypothesis will be
    # discarded. Reuse this window's encoding. Never reuse one across turns.
    rescue_samples = 0

    def generate_with_fallback(self, encoder_output, prompt, tokenizer, options):
        generate = super().generate_with_fallback
        primary = generate(encoder_output, prompt, tokenizer, options)
        if not self.rescue_samples or not (primary[1] <= FINAL_FLOOR):
            return primary
        try:
            heard = tokenizer.decode(primary[0].sequences_ids[0])
            if restricted_reading(heard):
                return primary
            tag, score = self.model.detect_language(encoder_output)[0][0]
            if tag != '<|en|>' or not .95 <= score <= 1:
                return primary
            english = copy.copy(tokenizer)
            english.language = english.tokenizer.token_to_id(tag)
            if english.language is None:
                return primary
            english.language_code = 'en'
            clean = self.get_prompt(english, [], without_timestamps=True)
            retry = generate(encoder_output, clean, english, options)
            result, confidence = retry[:2]
            if not (confidence > -.85 and 0 <= result.no_speech_prob < .35):
                return primary
            text = english.decode(result.sequences_ids[0]).strip()
            if (meaningful(text) and not restricted_reading(text) and
                    not suspect_caption(text) and not looping_decode(text, self.rescue_samples)):
                return retry
        except (AttributeError, IndexError, TypeError, RuntimeError, ValueError):
            # Language detection is optional on some local backends.
            pass
        return primary

    def draft_result(self, text, samples, audio=None):
        self.retry_full = (suspect_caption(text) or looping_decode(text, samples) or draft_credit_tail(text)
                           or (unreliable_draft(text, samples) and not bounded_emphasis(text, audio)))
        # Keep the last readable line. The next pass has more audio;
        # never block an incoming final to re-run this same partial.
        return '' if self.retry_full else text

    def encode(self, features):
        # Every compact shape still leaves ten or more seconds of silence.
        # Never crop an unrecognised frontend or a final.
        if self.short_window and not self.fixed_size and features.shape == (128, 3000):
            try:
                return super().encode(np.ascontiguousarray(features[:, :1800]))
            except (ValueError, RuntimeError):
                # Retry only an incompatible encoder, never the decoder.
                self.fixed_size = True
        if self.draft_columns < 3000 and features.shape == (128, 3000):
            features = np.ascontiguousarray(features[:, :self.draft_columns])
        return super().encode(features)

    def read_turn(self, audio, mode, hints, mps, filtered=None):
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
            # Whisper evaluates this generator lazily. Keep the option
            # strictly scoped to one unprompted final on the Mac fast path.
            rescue = mps and mode == 'final' and initial_prompt(hints) == initial_prompt('')
            self.rescue_samples = len(audio) if rescue and len(audio) <= 24 * 16000 else 0
            try:
                parts = list(region)
            finally:
                self.rescue_samples = 0
            kept = [s for s in parts if s.avg_logprob > FINAL_FLOOR]
            if (mode == 'final' and filtered is not None and len(kept) < len(parts)
                    and any(meaningful(s.text) for s in parts if not (s.avg_logprob > FINAL_FLOOR))):
                # Request-local only. Check the whole reading because a
                # restriction can straddle a weak segment boundary.
                filtered.append(''.join(s.text for s in parts))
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


_speech_punctuation = re.compile(r'[\s，。！、,.!]+')


def clear_envelope(audio):
    # Flat noise can also produce fluent-looking repeats. Require 10 dB
    # of within-turn contrast on 20 ms frames, not just a high peak.
    if audio is None or not 6 * 16000 <= len(audio) <= 24 * 16000 or not hasattr(audio, 'reshape'):
        return False
    frames = audio[:len(audio) // 320 * 320].reshape(-1, 320)
    low, high = np.percentile(np.mean(frames ** 2, axis=1), [20, 90])
    return high > max(10 * low, (280 / 32768) ** 2)


def bounded_emphasis(text, audio):
    """One short triplet between distinct phrases can request a timed read.

    Keep unreliable_draft strict for all existing automatic recovery paths.
    Punctuation is optional: a timestamped decoder often omits the commas.
    """
    if audio is None:
        return None
    samples = len(audio)
    line = _speech_punctuation.sub('', text)
    if len(line) > 7 * samples / 16000 or not re.fullmatch(r'[一-龥]+', line):
        return None
    match = re.search(r'([一-龥]{4,8})\1\1', line)
    if not match or len(set(match[1])) < 3 or line.count(match[1]) != 3:
        return None
    before, after = line[:match.start()], line[match.end():]
    if (min(len(before), len(after)) < 8 or len(match[0]) * 2 > len(line)
            or min(len(set(before)), len(set(after))) < 6 or before == after
            or unreliable_draft(before + match[1] + after, samples)
            or looping_decode(text, samples) or _possible_instruction(text) or draft_credit_tail(text)):
        return None
    if clear_envelope(audio):
        return [match.start() + i * len(match[1]) for i in range(4)]
    return None


def timed_phrases(audio, simplify, line, boundaries, words):
    """Veto even identical readings if a repetition has no separate voiced span."""
    if not words:
        return False
    previous = 0.
    offset = 0
    starts, ends = {}, {}
    for word in words:
        if not isinstance(getattr(word, 'word', None), str):
            return False
        token = _speech_punctuation.sub('', simplify.convert(word.word))
        if (not token or not line.startswith(token, offset)
                or any(not isinstance(getattr(word, key, None), (float, int, np.floating))
                       for key in ('start', 'end', 'probability'))
                or not .8 <= word.probability <= 1
                or not previous <= word.start < word.end <= len(audio) / 16000
                or word.start - previous > .7):
            return False
        starts[offset] = word.start
        offset += len(token)
        ends[offset] = previous = word.end
    for i, j in zip(boundaries, boundaries[1:]):
        if i not in starts or j not in ends or ends[j] - starts[i] < .1 * (j - i):
            return False
        span = audio[round(starts[i] * 16000):round(ends[j] * 16000)]
        if active_voice_blocks(span) < max(2, len(span) // 3200):
            return False
    return offset == len(line) and len(audio) / 16000 - previous <= .9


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
    # Cosine thresholds. The tentative band also sets how far one voice
    # must lead another, independent of the number of active speakers.
    POSSIBLE = .38
    MATCH = .52
    LEAD = MATCH - POSSIBLE
    BORDERLINE = MATCH + LEAD / 2
    STRONG = MATCH + LEAD

    def __init__(self, path):
        import sherpa_onnx as so
        self.encoder = so.SpeakerEmbeddingExtractor(so.SpeakerEmbeddingExtractorConfig(
            model=path, num_threads=2, debug=False, provider='cpu'))
        self.centers = []
        self.pending = []
        self.stable = set()
        self.support = {}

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

    def end_vectors(self, audio):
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
        return tuple(self.embedding(part) for part in windows)

    def end_similarity(self, audio):
        edges = self.end_vectors(audio)
        if edges is None or any(edge is None for edge in edges):
            return None
        return float(np.dot(*edges))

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
        active = active_voice_blocks(audio)
        if active < 6:
            return None, 'short'
        # Optional speaker analysis must not discard a successful transcript
        # if a short-window embedding cannot be computed.
        try:
            vector = self.embedding(audio)
            if vector is None:
                return None, 'uncertain'
            edges = self.end_vectors(audio)
            # No eligible pair is normal. A failed measurement on a pair
            # that qualified must not silently turn into a positive match.
            if edges is not None and any(edge is None for edge in edges):
                return None, 'uncertain'
            ends = float(np.dot(*edges)) if edges is not None else None
        except (RuntimeError, ValueError):
            return None, 'uncertain'
        if ends is not None and ends < .25:
            return None, 'change'
        return vector, None, ends, active, edges

    def nearest(self, vector):
        scores = np.dot(self.centers, vector)
        best = int(scores.argmax())
        score = float(scores[best])
        # Demand a full band for a borderline winner or a second
        # confident voice. A clear winner can outrank a tentative one.
        runner = max((s for i, s in enumerate(scores) if i != best), default=-1.)
        close = runner >= self.MATCH or score < self.BORDERLINE
        margin = self.LEAD if close else self.LEAD / 2
        if runner >= self.POSSIBLE and score - runner < margin:
            return None, score
        return best, score

    def distinct_return(self, vector, ends, nearest, score, unsupported=False):
        # A close match can be a second, similar-sounding voice. Require
        # two long turns with compatible ends and at least one strong
        # within-turn match. Only the audio from this session is used.
        if score < self.POSSIBLE:
            return None
        eligible = ends is not None and ends >= self.POSSIBLE and score < self.STRONG
        if nearest is None and (not eligible or score >= self.BORDERLINE):
            return None, 'uncertain'
        rival = False
        for _, previous, other, previous_quality, was_held, previous_score in self.pending:
            # A corroborated short reply may veto a split, never seed a voice.
            if previous_quality is None:
                continue
            if nearest is None:
                if (previous is None or not was_held or
                        float(vector @ self.centers[previous]) < self.POSSIBLE):
                    continue
            elif previous is None:
                # A previously tied observation had no chosen owner. Only
                # a fresh, clear ranking can resolve it, never a second tie.
                if float(other @ self.centers[nearest]) < self.POSSIBLE:
                    continue
            elif previous != nearest:
                continue
            # Both observations must prefer each other over the best
            # alternative available when each one was heard.
            if float(other @ vector) < max(self.STRONG, max(previous_score, score) + self.LEAD):
                continue
            if not eligible or max(ends, previous_quality) < self.MATCH:
                rival = rival or was_held
                continue
            owner = previous if nearest is None else nearest
            self.pending = [t for t in self.pending if t[1] != owner and t[2] is not other]
            if len(self.centers) >= 6:
                return None, 'uncertain'
            seed = vector + other
            self.support[len(self.centers)] = (vector, vector)
            self.centers.append(seed / max(1e-9, np.linalg.norm(seed)))
            return len(self.centers), None
        if nearest is None:
            self.pending.append((13, None, vector, ends, True, score))
            return None, 'uncertain'
        # Allow two rounds of six subsequent accepted turns to return.
        # For a voice heard only once, a marginal advantage over the
        # match threshold cannot offset equally weak within-turn evidence.
        weak_ends = eligible and nearest not in self.stable and score - self.MATCH < self.MATCH - ends
        held = unsupported or score < self.MATCH or weak_ends
        # Without enough evidence to confirm a return, a much closer held
        # voice can veto attribution but never supply an identity.
        if rival and not held:
            return None, 'uncertain'
        if not eligible:
            return (None, 'uncertain') if unsupported else None
        self.pending.append((13, nearest, vector, ends, held, score))
        if held:
            return (None if unsupported else nearest + 1), 'uncertain'
        return None

    def enroll(self, analysis, sample_count):
        # Only an accepted turn can change this short-lived, in-memory
        # record. The parallel analysis worker never touches the roster.
        self.pending = [(ttl - 1, *entry) for ttl, *entry in getattr(self, 'pending', []) if ttl > 1]
        self.stable = getattr(self, 'stable', set())
        self.support = getattr(self, 'support', {})
        vector, reason, *quality = analysis
        if reason or vector is None:
            return None, reason
        if sample_count < 16000:
            return None, 'short'
        return self.assign(vector, sample_count, *quality)

    @staticmethod
    def updated_center(center, vector):
        mean = .8 * center + .2 * vector
        return mean / max(1e-9, np.linalg.norm(mean))

    def split_conflict(self, vector, nearest):
        # A held observation is never an identity. Would the usual update
        # have put this new voice in the review band of the same center?
        center = self.centers[nearest]
        record = self.support.get(nearest)
        observed = record[1] if record is not None else center
        for _, owner, other, quality, held, peak in self.pending:
            if not held or owner != nearest:
                continue
            # A corroborated reply is marked with no edge score. A lone
            # long turn needs a full match to the original observation.
            minimum = self.POSSIBLE if quality is None else self.MATCH
            if peak < minimum or float(other @ vector) < self.MATCH:
                continue
            if float(self.updated_center(center, other) @ vector) < self.POSSIBLE:
                continue
            # A seeded center can already contain an unconfirmed turn.
            # The veto must stand without that extra vote as well.
            if observed is not center:
                if float(observed @ other) < minimum:
                    continue
                if float(self.updated_center(observed, other) @ vector) < self.POSSIBLE:
                    continue
            return True
        return False

    def new_voice(self, vector, nearest, score, active):
        # Below the existing-voice band, require at least half an edge
        # window of activity to split a similar voice. Once a stable voice
        # exists, require a full window against a less reliable center.
        if len(self.centers) >= 6:
            return None, 'uncertain'
        needed = 24 if self.stable and nearest not in self.stable else 12
        if score >= .25 and active is not None and active < needed:
            return None, 'uncertain'
        # This turn already qualifies for a new number on its own. A
        # single previously held long turn can support the new center
        # only if it clearly prefers it over every existing voice.
        matches = []
        for i, (_, _, other, quality, held, peak) in enumerate(self.pending):
            if held and quality is not None and quality >= self.MATCH:
                previous = max(float(c @ other) for c in self.centers)
                if float(other @ vector) >= max(self.MATCH, max(peak, previous) + self.LEAD):
                    matches.append(i)
        # Independent new-voice support takes precedence over a veto.
        if (not matches and nearest not in self.stable and score >= .25
                and self.split_conflict(vector, nearest)):
            return None, 'uncertain'
        self.support[len(self.centers)] = (vector, vector)
        if len(matches) == 1:
            other = self.pending.pop(matches[0])[2]
            seed = vector + other
            vector = seed / max(1e-9, np.linalg.norm(seed))
        self.centers.append(vector)
        return len(self.centers), None

    def supported_reply(self, vector, k, recent):
        # A short return may be closer to the average of confirmed
        # observations than to the moving center. This read-only check
        # cannot introduce a new identity, move a center or confirm itself.
        if k not in self.stable or k not in self.support:
            return False
        total, last = self.support[k]
        if float(vector @ last) < self.POSSIBLE:
            return False
        similarity = float(total @ vector) / max(1e-9, np.linalg.norm(total))
        rival = max((float(c @ vector) for j, c in enumerate(self.centers) if j != k), default=-1.)
        for j in self.stable - {k}:
            if j in self.support:
                other = self.support[j][0]
                rival = max(rival, float(other @ vector) / max(1e-9, np.linalg.norm(other)))
        # The slow estimate must lift their joint confidence above the
        # usual threshold, not just cross it on its own.
        if (similarity + recent) / 2 < max(self.MATCH, rival + self.LEAD):
            return False
        return not any(held and quality is not None and float(other @ vector) >= self.MATCH
                       for _, _, other, quality, held, _ in self.pending)

    def assign(self, vector, sample_count, ends=None, active=None, edges=None):
        # Below two seconds the activity estimator lacks its adaptive
        # noise floor. Padding must not supply a missing second of speech.
        brief = sample_count < 24000 or (sample_count < 32000 and active is not None and active < 10)
        if not self.centers:
            if brief:
                return None, 'short'
            self.centers.append(vector)
            return 1, None
        k, score = self.nearest(vector)
        # Reuse the two already computed windows only at commit time.
        if edges is not None:
            supported = set()
            for edge in edges:
                index, strength = self.nearest(edge)
                if index is not None and strength >= self.MATCH:
                    supported.add(index)
            if len(supported) > 1:
                return None, 'change'
            if supported and (k not in supported or score < self.POSSIBLE):
                return None, 'uncertain'
        long_turn = sample_count >= 5 * 16000
        if k is None:
            # Ties cannot name a voice. Only the two measured windows can
            # support a still-unbound observation for a later return.
            return self.distinct_return(vector, ends if long_turn and edges is not None else None, None, score)
        # Once multiple voices have appeared, don't let a borderline
        # whole-turn match validate a single observation when neither
        # independent end supports it. Keep a possible return available.
        unsupported = (edges is not None and len(self.centers) > 1 and k not in self.stable
                       and self.MATCH <= score < self.BORDERLINE
                       and (ends < self.POSSIBLE or any(float(c @ vector) >= .25
                                                       for j, c in enumerate(self.centers) if j != k))
                       and all(float(edge @ self.centers[k]) < self.MATCH for edge in edges))
        decision = self.distinct_return(vector, ends if long_turn else None, k, score, unsupported)
        if decision is not None:
            return decision
        if brief:
            if score < self.POSSIBLE:
                return None, 'short'
            if score < self.STRONG:
                return None, 'uncertain'
            return (k + 1, None) if k in self.stable else (None, 'short')
        if score < self.POSSIBLE:
            return self.new_voice(vector, k, score, active)
        if score < self.MATCH:
            if (not long_turn and active is not None and active >= 10
                    and self.supported_reply(vector, k, score)):
                return k + 1, None
            # Keep evidence of a repeated near match, not of an isolated
            # or brief turn. A missing edge score marks a veto-only entry.
            # It expires normally and cannot corroborate another entry.
            if (not long_turn and active is not None and active >= 10 and k not in self.stable
                    and any(held and q is not None and owner == k and float(other @ vector) >= self.MATCH
                            for _, owner, other, q, held, _ in self.pending)):
                self.pending.append((13, k, vector, None, True, score))
            return k + 1, 'uncertain'
        self.stable.add(k)
        # One running sum and one witness per center. No history of
        # utterances and no accumulation from a read-only short reply.
        total = self.support[k][0] if k in self.support else self.centers[k]
        self.support[k] = (total + vector, vector)
        self.centers[k] = self.updated_center(self.centers[k], vector)
        return k + 1, None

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


def _whole_retry(parts):
    return all(-1 < s.avg_logprob <= 0 and 0 <= getattr(s, 'no_speech_prob', 0) < .55 for s in parts)


def _same_utterance(original, retry):
    """Critical marks can agree even when the rest is a different sentence."""
    if not same_recovery_marks(original, retry):
        return False
    left, right = (re.sub(r'[\W_]+', '', s).casefold() for s in (original, retry))
    if left == right:
        return True
    # Preserve ordinary spelling corrections, including short answers.
    delta = SequenceMatcher(None, left, right, autojunk=False)
    if not delta.find_longest_match().size or (max(len(left), len(right)) >= 8 and delta.ratio() < .75):
        return False
    return all(op == 'equal' or max(j - i, end - k) < 4
               for op, i, j, k, end in delta.get_opcodes())


def recheck(engine, audio, simplify, original, hints='', retry=False):
    caption = suspect_caption(original)
    if not caption and not retry:
        return original, None, None
    try:
        region, _ = engine.transcribe(audio, language='zh', beam_size=5 if retry else 1, temperature=0,
            initial_prompt=initial_prompt('' if caption else hints),
            condition_on_previous_text=False, without_timestamps=False, no_speech_threshold=.45,
            repetition_penalty=1.12)
        parts = list(region)
        recovered = simplify.convert(''.join(s.text for s in parts)).strip()
        if not _whole_retry(parts):
            # Joining just the strong sides can erase a negation or a privacy
            # request. A no-record veto still has to reach the local service.
            if _possible_instruction(recovered):
                return '', original + '\n' + recovered, None
            if meaningful(recovered) and not same_recovery_marks(original, recovered):
                # A weak denial can veto the low-confidence original, but
                # cannot be displayed as an alternative transcription.
                return '', original, None
            return ('', original, None) if caption else (original, None, None)
        if not meaningful(recovered) or suspect_caption(recovered):
            return ('', original, None) if caption else (original, None, None)
        if caption:
            return '', recovered, None
        # A low-confidence retry becomes a reviewable suggestion with the
        # original decoding kept as "heard", never a silent overwrite.
        if recovered != original:
            # A second decode cannot override a disputed amount, negation
            # or privacy request, even if it has better likelihood.
            if not _same_utterance(original, recovered):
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


def _possible_prefix(prefix, seen):
    return 1 <= len(prefix) <= 7 and len(seen) >= max(14, 3 * len(prefix)) and seen.startswith(prefix)


def recover_prefix(engine, audio, simplify, text, witness):
    """Music or a change of voice can erase everything after an opening.
    Only accept words heard again in a fresh, unprompted decode of this PCM.
    """
    if not witness or len(audio) < 6 * 16000:
        return text
    def compact(s):
        return re.sub(r'[\W_]+', '', s)
    prefix, seen = compact(text), compact(witness)
    # A time-shifted reading cannot adjudicate a command at the beginning.
    # Only recover_gap may ask for a full-span check of that ambiguity.
    if (not _possible_prefix(prefix, seen) or suspect_caption(text) or _projection_scope(text)
            or unreliable_draft(witness, len(audio))):
        return text
    try:
        # Replaying the identical musical onset often yields the identical
        # few words. Shift the start, never the end. Keep the original
        # prefix only when the retry begins exactly at the witnessed join.
        region, _ = engine.transcribe(
            audio[14400:], language='zh', beam_size=1, temperature=0, condition_on_previous_text=False,
            without_timestamps=True, no_speech_threshold=.5, repetition_penalty=1.08)
        parts = list(region)
        if not _whole_retry(parts):
            return text
        retry = simplify.convert(''.join(s.text for s in parts)).strip()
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
        if not (same_recovery_marks(witness, candidate) and
                same_recovery_marks(text, candidate, 'prefix')):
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


# A second language must not resolve a disputed number, privacy request,
# correction or negation. Leave the usual missing/review path in control.
_sensitive_english = re.compile(
    r"\b(?:no|not|never|without|none|cannot|\w+n['’]t|fail(?:ed)?|minus|negative|"
    r"zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|"
    r"fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|"
    r"hundred|thousand|million|billion|trillion|percent|half|quarter|double|twice|"
    r"correct(?:ion)?|stop|cancel|remove|withdraw|record|recording|publish|confidential|private|privacy|password|secret)\b", re.I)


def restricted_reading(text):
    return protected_tokens(text) or _sensitive_english.search(text)


# These marks veto automatic replacements only. They never supply words.
# Canonicalise printed hyphens only inside a label, never signed values.
_recovery_id = re.compile(
    r'(?<![A-Za-z0-9])(?:[A-Za-z]{1,12}\d{0,4}|(?:图|表)\s*\d{1,6})(?:[-‐]\d{1,8})+(?!\d)')
_recovery_name = re.compile(
    r'(?:(?:全称|简称|名称|名字|术语|词|概念|说法|代号|品牌)[，,:\s]*(?:是|叫[做作]?)|'
    r'(?:项目|产品|工具|系统|软件|它)叫[做作]?|叫做|叫作|名叫|名为|称为|称作|(?<![a-z])(?:named|called)\s+)'
    r'[“「"‘\s]*([一-龥a-z][一-龥a-z0-9+#.-]{0,30}(?:[ \t]+[a-z0-9+#.-]{1,30}){0,4})', re.I)
_recovery_anchor = re.compile(
    r'[甲乙丙丁东西南北A-Z](?:组|队|方|班|门|区|站|侧|仓|厂|店|线|公司)|'
    r'仅限|仅仅|仅|只限|只有|只能|除非|否则|可能|或许|也许|预计|估计|大概|疑似|暂时|暂定|待定|尚待|'
    r'必须|至少|至多|最多|不超过|以内|以上|以下|向左|向右|往左|往右|左边|右边|'
    r'转入|转出|发出|接收|赞成|反对|支持|拒绝|暂缓|取消|同意|否决|低于|高于|超过|不足|'
    r'[±‐–—](?=[\d零〇一二两三四五六七八九十百千万亿])|'
    r'(?<![\d零〇一二两三四五六七八九十百千万亿])(?:\d+(?:[.,]\d+)*|[零〇一二两三四五六七八九十百千万亿]+)\s*'
    r'(?:毫升|升|毫克|毫米|成|折|μg|μm|摄氏度|华氏度|公里|厘米|千米|平方米|平方公里|吨|套|台|份|件|'
    r'°[CF]|[a-zA-Z]{1,8}(?:/[a-zA-Z]{1,6})?(?![a-zA-Z]))|' + _protected.pattern)


def recovery_marks(text):
    normalized = unicodedata.normalize('NFKC', text)
    normalized = _recovery_id.sub(lambda m: m.group().replace('‐', '-'), normalized)
    labels = _recovery_id.findall(normalized)
    # Retain the digits and any attached unit in the ordinary checks.
    plain = _recovery_id.sub(lambda m: m.group().replace('-', '/'), normalized)
    # Python's Unicode word boundaries do not split Chinese from English.
    english = re.sub(r'[\u3400-\u9fff]', ' ', normalized).casefold()
    # Do not join an English unit to the next word when folding ASR spaces.
    joined = re.sub(r'(?<![a-zA-Z])\s+|\s+(?![a-zA-Z])', '', plain)
    return (protected_tokens(plain), labels,
            _recovery_anchor.findall(joined),
            [s.rstrip('.') for s in _recovery_name.findall(normalized)],
            _sensitive_english.findall(english), re.findall(r'\boff\s+the\s+record\b', english))


def same_recovery_marks(source, candidate, part=None):
    if source == candidate:
        return True
    # 别 alone cannot distinguish a different target, a question or the
    # beginning of an ordinary verb. Never extend an order from a fragment.
    if _projection_scope(source) != _projection_scope(candidate):
        return False
    for before, after in zip(recovery_marks(source), recovery_marks(candidate)):
        if part and not before:
            continue
        if part == 'prefix':
            after = after[:len(before)]
        elif part == 'suffix':
            after = after[-len(before):]
        if before != after:
            return False
    # An exchange of the same words can swap payer and payee even when all
    # quantities agree. Punctuation-only and ordinary wording changes pass.
    direction = r'给|向|由|比|负责|高于|低于|支持|反对|接替|取代|委托|击败'
    if not part and re.search(direction, source):
        a, b = (re.sub(r'[\W_]+', '', s) for s in (source, candidate))
        if a != b and len(a) == len(b) and sorted(a) == sorted(b):
            diff = [i for i, (x, y) in enumerate(zip(a, b)) if x != y]
            if re.search(direction, a[diff[0]:diff[-1] + 1]):
                return False
    return True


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


def independent_read(engine, audio, simplify, mps, word_times=None):
    """Decode the original audio without a prompt or a previous transcript."""
    try:
        regions, _ = engine.transcribe(
            audio, language='zh', beam_size=2 if mps else 3, temperature=0,
            condition_on_previous_text=False, without_timestamps=False,
            no_speech_threshold=.55, repetition_penalty=1.05,
            **({'word_timestamps': True} if word_times is not None else {}))
        parts = list(regions)
        if not parts or any(not hasattr(p, 'no_speech_prob') for p in parts) or not _whole_retry(parts):
            return ''
        if word_times is not None and all(p.avg_logprob > -.55 and p.no_speech_prob < .35
                                          and getattr(p, 'words', None) for p in parts):
            word_times.extend(w for p in parts for w in p.words)
        return simplify.convert(''.join(p.text for p in parts)).strip()
    except (ValueError, RuntimeError, TypeError, AttributeError):
        return ''


def short_review(engine, audio, simplify, mps):
    """Only a presenter-side candidate. Never replace or enrol a final."""
    if not 6400 <= len(audio) < 6 * 16000:
        return ''
    # The optional CPU check competes with the regular group for one slot.
    # Keep every sample, the original beam and the same confidence tests.
    # Scope the shorter silence pad to consumption of this lazy iterator.
    compact = not mps and getattr(engine, 'background_review', False) is True
    if compact:
        engine.short_window = True
    try:
        text = independent_read(engine, audio, simplify, mps)
    finally:
        if compact:
            engine.short_window = False
    if (not meaningful(text) or suspect_caption(text) or unreliable_draft(text, len(audio))
            or looping_decode(text, len(audio)) or draft_credit_tail(text)):
        return ''
    return text


# A short projection instruction can end at 投. Keep clause boundaries so
# it does not also match the beginning of 投票, 投资, 投递, etc.
_spoken_item = r'[这那上下]一?(?:句话?|段(?:话|内容|发言)?)'
_bare_projection = re.compile(
    r'(?:(?<![分特识辨区级类个鉴差判性])别|(?<=部分)别|不要|勿|不用|不必|不需要|先不|暂时?不|禁止|不得|不许|不想|不能|不再|停止|暂停)'
    r'(?:再|继续)?(?:[把将]' + _spoken_item + r')?投(?:上去|出来|出去)?(?:' + _spoken_item + r')?'
    r'[了啦吧啊呀哈哦]{0,2}(?=$|[,。.!?;、:])')


# A broader fence than the command grammar is intentional: a mismatch
# can stop automatic recovery but must never apply a cross-turn order.
_possible_release = re.compile(
    r'(?:别|不要|先不|暂时?不|不必|不需要|不用|勿|不得|不许|禁止|不准|不想|不能|不可|不再)'
    r'(?:再|继续)?(?:[把将][^,。.!?;:]{1,24})?(?:直接|对外|给)?'
    r'(?:放出[来去]|播出|投出[来去]|投放|显示出来|发[给到在])')
_spoken_scope = re.compile(
    r'(?:[下后][面边]?|接下来|上|刚才|刚刚|这)[^,。.!?;:]{0,10}(?:句|段)(?:话)?[,。:]?'
    r'[^。.!?;:]{0,22}(?:保密|上屏|投屏|投影|大屏|公屏|屏幕|公开|白板|观众|投放|显示|展示|发[上出]|往外发|放出)')


def _projection_scope(text):
    """Preserve both the order and its stated scope, including attribution."""
    if not re.search(r'[投放播显发句段]', text):
        return None
    clean = unicodedata.normalize('NFKC', text)
    value = ''.join(c for c in clean if not c.isspace() and unicodedata.category(c) != 'Cf')
    if _bare_projection.search(value) or _possible_release.search(value):
        return value.rstrip('。.!')
    if re.search(r'[不别勿禁密]', value) and _spoken_scope.search(value):
        return value.rstrip('。.!')
    return None


def _possible_instruction(text):
    """A veto on discarding a reading, never permission to publish it."""
    clean = unicodedata.normalize('NFKC', text)
    if _projection_scope(clean):
        return True
    english = re.sub(r'[\u3400-\u9fff]', ' ', clean)
    return bool(re.search(r'撤回|撤销|删掉|删除|收回|取消展示|更正|改口|口误|说错|保密|机密|隐私|私密|不公开|不外传|'
                          r'(?:不要|别|勿|不用|不必|不需要|先不|暂时?不|禁止|不得|不许|不想|不能|不再|停止|暂停)'
                          r'.*(?:记|录音|屏|投影|公开|展示|播出|播放|发[送出布]|外传|显示|看|分享|放出|画布|'
                          r'呈现|出现|写[上出]|贴出|打出|画出|挂出|投放)',
                          re.sub(r'[\W_]+', '', clean))
                or re.search(r"\b(?:off\s+the\s+record|(?:do\s+not|don['’]t|stop)\s+(?:record(?:ing)?|publish)|"
                             r"withdraw|confidential|private|privacy|secret)\b", english, re.I))


# The explicit, unconditional subset of noRecordInReadings in withdrawal.js.
# Never send the discarded surrounding content or synthesize a command.
_explicit_no_record = re.compile(
    r"(?:别|不\s*要|请\s*勿)\s*记\s*录|\b(?:do\s+not|don[’']t)\s+record\b|\boff\s+the\s+record\b", re.I)


def filtered_veto(filtered, kept, simplify):
    if not filtered:
        return False, None
    raw = simplify.convert(filtered.pop())
    cue = _explicit_no_record.search(raw)
    if cue:
        return True, cue[0]
    # Never glue the strong sides around a missing phrase. Even if the
    # whole primary fell below the floor, a restriction vetoes restoration.
    return bool(kept or _possible_instruction(raw) or restricted_reading(raw)), None


def _collapsed_tail(engine, audio, simplify, text, seen, saved, mps, hold=None):
    """The earlier partial may have ended before the surviving words began.

    This route has no authority to restore anything. Look for two disjoint
    anchors in one independent reading, never splice them into a new line.
    """
    # A real instruction must still take the normal withdrawal/privacy path.
    # This veto only skips an optional retry. The service still checks both
    # readings for non-retention before sending a review to the presenter.
    if (_possible_instruction(text)
            or SequenceMatcher(None, seen, saved, autojunk=False).find_longest_match().size >= 5):
        return text, None
    retry = independent_read(engine, audio, simplify, mps)
    # A contested no-record cue can change the whole sentence. Forward it
    # to noRecordInReadings even if alignment fails. No final is issued.
    if _possible_instruction(retry):
        if hold is not None:
            hold.append('tail-veto')
        return '', text + '\n' + retry
    words = re.sub(r'[\W_]+', '', retry).casefold()
    if (len(words) < len(saved) + 12 or not meaningful(retry) or suspect_caption(retry)
            or unreliable_draft(retry, len(audio)) or looping_decode(retry, len(audio))
            or draft_credit_tail(retry)):
        return text, None
    # The earlier evidence must match independently of the entire suffix.
    # Two interior differences can warrant a *review*, never a replacement.
    head, tail = words[:-len(saved)], words[-len(saved):]
    before = SequenceMatcher(None, seen, head, autojunk=False).get_matching_blocks()
    after = SequenceMatcher(None, saved, tail, autojunk=False).get_matching_blocks()
    if (max(b.size for b in before) < 10 or sum(b.size for b in before) < max(12, .75 * len(seen))
            or sum(b.size for b in after) < len(saved) - 2):
        return text, None
    if hold is not None:
        hold.append('tail-match')
    return '', text + '\n' + retry


def recover_gap(engine, audio, simplify, text, witness, mps, review_only=False, hold=None):
    """One independent pass for a missing final or a dropped opening.

    A preview may request a re-listen but never supplies output tokens. In
    particular keep the normal confidence filter and never stitch two reads.
    """
    if not witness or len(audio) < 6 * 16000 or suspect_caption(text):
        return text, None

    def compact(s):
        return re.sub(r'[\W_]+', '', s).casefold()

    seen, saved = compact(witness), compact(text)
    if len(seen) < 14 or suspect_caption(witness):
        return text, None
    boundaries = None
    if unreliable_draft(witness, len(audio)):
        boundaries = bounded_emphasis(witness, audio)
        if text or not boundaries:
            return text, None
    order_prefix = _possible_prefix(saved, seen) and _projection_scope(text) is not None
    if saved and not order_prefix:
        # A different spelling or a normal trailing completion is not a gap.
        # Require a long, *exact* interior match to the final's opening.
        if len(saved) < 12:
            return text, None
        # Two parallel clauses can begin identically. Looking only at the
        # first occurrence masks the loss of the entire earlier clause.
        split = len(seen) - len(saved)
        if (split >= 14 and seen.startswith(saved[:10]) and seen.endswith(saved)
                and len(witness.encode('utf-16-le', 'surrogatepass')) < 2 * 192
                and seen.count(saved) == 1 and not _possible_instruction(text)
                and not _possible_instruction(witness) and re.fullmatch(r'[一-龥]+', seen)
                and clear_envelope(audio)):
            boundaries = [0, split, len(seen)]
        elif seen.find(saved[:10]) < 5:
            # Only a collapsed same-turn preview can request this check.
            # listening.js also flags evidence truncated at 192 characters.
            if (review_only is True and len(witness.encode('utf-16-le', 'surrogatepass')) < 2 * 192
                    and not looping_decode(witness, len(audio)) and not draft_credit_tail(witness)):
                return _collapsed_tail(engine, audio, simplify, text, seen, saved, mps, hold)
            return text, None
    times = [] if boundaries else None
    retry = independent_read(engine, audio, simplify, mps, times)
    # Do not discard a short order before it reaches the service's privacy
    # checks. Neither a contested interpretation nor a draft is an action.
    if retry and (_projection_scope(text or witness) != _projection_scope(retry)
                  or (_possible_instruction(retry) and not _possible_instruction(text or witness))):
        if hold is not None:
            hold.append('scope-veto')
        return '', (text + '\n' + retry if text else retry)
    if order_prefix:
        return text, None
    words = compact(retry)
    if (len(words) < 14 or suspect_caption(retry) or draft_credit_tail(retry)
            or looping_decode(retry, len(audio))):
        return text, None
    if not boundaries and unreliable_draft(retry, len(audio)):
        # Only the second pass heard the triplet. Preserve it for review,
        # without making it a final or inventing the missing repetition.
        if not saved and bounded_emphasis(retry, audio):
            if hold is not None:
                hold.append('review-only' if review_only else 'guarded')
            return '', retry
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
    aligned = (overlap >= max(12, .75 * len(seen), .58 * len(words))
               and blocks[0].a <= 3 and blocks[0].b <= 3)
    agree = aligned and same_recovery_marks(witness, retry)
    # Equal words alone do not establish how many times they were said.
    if boundaries:
        agree = (agree and _speech_punctuation.sub('', retry) == _speech_punctuation.sub('', witness) == seen
                 and timed_phrases(audio, simplify, seen, boundaries, times))
    # A missing original cannot confirm a correction or an instruction.
    # Even an identical preview and re-read may share the same ASR error.
    if not saved and (_possible_instruction(witness) or _possible_instruction(retry)):
        agree = False
    if saved and not same_recovery_marks(text, retry, 'suffix'):
        agree = False
    for op, i, j, k, end in match.get_opcodes():
        if op == 'equal':
            continue
        if protected_tokens(seen[i:j]) or protected_tokens(words[k:end]):
            agree = False
        # A large common prefix cannot vouch for an extra conclusion, a
        # missing clause or another repeat. Retain isolated interior spelling
        # differences under the existing entity, value and polarity checks.
        if not saved and (op != 'replace' or i == 0 or j == len(seen) or j - i != 1 or end - k != 1):
            agree = False
    if review_only or not agree:
        if hold is not None:
            # Report the first decisive fence only. Do not repeat checks
            # or reveal which word, speaker or protected marker differed.
            hold.append('review-only' if review_only else 'alignment' if not aligned else 'guarded')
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
        audit = request.get('audit13') is True and request.get('mode', 'final') == 'final'
        if len(audio) < 6400:
            send({'text':'', 'audit13':['too-short', False]} if audit else {'text':''})
            continue
        mode = request.get('mode', 'final')
        # At five seconds we also check both ends for a speaker change.
        # Short turns do not justify the extra scheduling overhead.
        analysis = None
        if pool and mode == 'final' and len(audio) >= 5 * 16000:
            analysis = pool.submit(speakers.analyze, audio)
        hints = request.get('hints', '')
        filtered = []
        if mode == 'review' and (request.get('gapEvidence') or {}).get('shortReview'):
            text = short_review(engine, audio, simplify, is_mps)
        else:
            text = simplify.convert(engine.read_turn(audio, mode, hints, is_mps, filtered))
        if not meaningful(text):
            text = ''
        tentative = None
        gap_review = None
        gap_restored = False
        heard = None
        # Observe existing branch decisions only. No scores, tokens or
        # parameters cross the worker boundary in the optional report.
        hold = [] if audit else None
        if audit:
            initial = 'low' if engine.needs_retry else 'kept' if text else 'empty'
            retried = False
        blocked, cue = filtered_veto(filtered, text, simplify)
        if blocked:
            text, gap_review = '', cue
        elif mode == 'final' and looping_decode(text, len(audio)):
            tentative, text = review_loop(engine, audio, simplify, text), ''
        elif mode == 'final':
            decoded = text
            evidence = request.get('gapEvidence') or {}
            # A collapsed or clipped preview may only request a private read.
            # Do not let a shorter witness restore words via the shifted pass.
            if not evidence.get('reviewOnly'):
                text = recover_prefix(engine, audio, simplify, text, request.get('witness'))
            first = text
            text, gap_review = recover_gap(engine, audio, simplify, text, evidence.get('text'), is_mps,
                                           evidence.get('reviewOnly', False), hold)
            gap_restored = bool(text and text != first)
            # A failed gap recovery is speaker-only. Do not run another
            # automatic pass on that hold or on a restored prefix.
            retry = engine.needs_retry and bool(text) and text == decoded and not gap_review
            if audit:
                retried = bool(retry)
            text, tentative, heard = recheck(engine, audio, simplify, text, hints, retry)
            if retry and not text and tentative and not suspect_caption(decoded):
                gap_review, tentative = tentative, None
            if is_mps and initial_prompt(hints) == initial_prompt('') and not gap_restored and text and not heard:
                checked = recheck_name(engine, audio, simplify, text)
                if checked != text:
                    heard, text = text, checked
        elif mode == 'draft':
            text = engine.draft_result(text, len(audio), audio)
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
        if audit:
            message['audit13'] = [initial, retried, *hold]
        send(message)
    if pool is not None:
        pool.shutdown()
