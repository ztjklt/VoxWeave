"""Numerical diagnostics only. Called by diagnose-gaps.mjs, never by the app."""
import base64
import json
from pathlib import Path
import re
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))
from server.local_asr import SessionWhisper, convert, OpenCC, recover_prefix, recover_gap, recheck, meaningful


def inspect(engine, simplify, raw):
    audio = convert(raw)
    # Recreate a short leading draft and a late witness on the same PCM.
    # The original run did not save draft text or draft decode boundaries.
    def draft(seconds):
        prefix = audio[:int(seconds * 16000)]
        text = simplify.convert(engine.read_turn(prefix, "draft", "", True))
        return engine.draft_result(text, len(prefix))

    early = draft(2.5)
    drafts = [draft(t) for t in (8.5, 9.5, 10.5, 11.3)]
    witness = drafts[-1]
    longest = max(drafts,key=len)
    review_only = len(witness) < .65 * len(longest)
    evidence = longest if review_only else witness
    original = engine.transcribe
    raw_regions, options = [], {}

    def observe(samples, **kwargs):
        options.update(kwargs)
        regions, info = original(samples, **kwargs)
        raw_regions.extend(regions)
        return iter(raw_regions), info

    # Use the production decoder, confidence check and recovery path. No
    # model hints or recognized words pass through the diagnostic output.
    engine.transcribe = observe
    try:
        accepted = simplify.convert(engine.read_turn(audio, "final", "", True))
    finally:
        engine.transcribe = original
    decoded = accepted if meaningful(accepted) else ''
    recovered = recover_prefix(engine, audio, simplify, decoded, witness)
    final, uncertain, _ = recheck(engine, audio, simplify, recovered,
                                  retry=engine.needs_retry and bool(decoded) and decoded == recovered)

    # Only a comparison. Never append or send this candidate to the canvas.
    options.update(initial_prompt=None, without_timestamps=False)
    alt = list(original(audio, **options)[0])
    candidate = simplify.convert("".join(r.text for r in alt if r.avg_logprob > -1.25)).strip()
    early_numbers = set(re.findall(r"\d+", early))
    corrected, review = recover_gap(engine, audio, simplify, final, evidence, True, review_only)

    def stats(regions, text):
        return {
            "scores": [round(s.avg_logprob, 4) for s in regions],
            "noSpeechProb": [round(s.no_speech_prob, 4) for s in regions],
            "rawCharacters": sum(len(s.text.strip()) for s in regions),
            "retainedCharacters": len(text),
            "matchingEarlyNumbers": len(early_numbers.intersection(re.findall(r"\d+", text))),
        }

    return {
        "diagnosticDraftSeconds": [2.5, 8.5, 9.5, 10.5, 11.3],
        "draftLengths": [len(d) for d in drafts],
        "afterRecovery": {
            "retainedCharacters": len(corrected),
            "changed": corrected != final,
            "forReview": bool(review),
            "olderWitness": review_only,
            "matchingEarlyNumbers": len(early_numbers.intersection(re.findall(r"\d+", corrected))),
            "witnessNumbersMatch": re.findall(r"\d+",witness)==re.findall(r"\d+",candidate),
        },
        "earlyDistinctNumberCount": len(early_numbers),
        "witnessCharacters": len(witness),
        "standard": stats(raw_regions, accepted),
        "emptyAfterLocalChecks": not final,
        "sentForCaptionCheck": bool(uncertain),
        "diagnosticTimestamped": stats(alt, candidate),
    }


if __name__ == "__main__":
    cache = Path.home() / ".cache/huggingface/hub/models--mobiuslabsgmbh--faster-whisper-large-v3-turbo/snapshots"
    model = next(p for p in sorted(cache.iterdir()) if all(
        (p / name).is_file() for name in ("config.json", "tokenizer.json", "model.bin")))
    engine = SessionWhisper(str(model), device="mps", cpu_threads=6,
                            compute_type="float16", local_files_only=True)
    simplify = OpenCC("t2s")
    frames = json.load(sys.stdin)
    print(json.dumps([inspect(engine, simplify, base64.b64decode(b)) for b in frames], allow_nan=False))
