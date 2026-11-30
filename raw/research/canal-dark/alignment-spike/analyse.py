"""Compare a word-timed transcript with the known script and with reference word starts.

usage: analyse.py <script.txt> <hyp palavras.json> [--ref boundaries.json | --sentences meta.json]
Prints one JSON line: script words, words matched, word error rate, and start-time error
(median, p90, max, share within 0.1/0.25 s) over the script words that have a reference start.
"""
import difflib
import json
import re
import statistics
import sys
import unicodedata


def norm(w):
    w = unicodedata.normalize("NFKD", w.lower())
    w = "".join(c for c in w if not unicodedata.combining(c))
    return re.sub(r"[^\w]", "", w.replace(".", "")) if w else ""


def tokens(text):
    return [t for t in (norm(x) for x in text.split()) if t]


if __name__ == "__main__":
    args = sys.argv[1:]
    script = tokens(open(args[0], encoding="utf-8").read())
    hyp = [h for h in json.load(open(args[1], encoding="utf-8")) if norm(h["w"])]
    hyp_words = [norm(h["w"]) for h in hyp]

    # Reference start per script word index (None when the reference does not time that word).
    ref = [None] * len(script)
    if "--ref" in args:
        bounds = json.load(open(args[args.index("--ref") + 1], encoding="utf-8"))
        flat = []
        for b in bounds:
            parts = tokens(b["w"])
            for i, p in enumerate(parts):
                flat.append((p, b["s"] if i == 0 else None))
        sm = difflib.SequenceMatcher(a=script, b=[p for p, _ in flat], autojunk=False)
        for a, b, n in sm.get_matching_blocks():
            for k in range(n):
                ref[a + k] = flat[b + k][1]
    elif "--sentences" in args:
        meta = json.load(open(args[args.index("--sentences") + 1]))
        raw = open(args[0], encoding="utf-8").read().strip()
        sentences = [s for s in re.split(r"(?<=[.!?:])\s+", raw) if s]
        t, idx = 0.0, 0
        for s, d in zip(sentences, meta["durations"]):
            ref[idx] = t
            idx += len(tokens(s))
            t += d

    sm = difflib.SequenceMatcher(a=script, b=hyp_words, autojunk=False)
    matched = {}
    for a, b, n in sm.get_matching_blocks():
        for k in range(n):
            matched[a + k] = b + k
    ops = sm.get_opcodes()
    edits = sum(max(i2 - i1, j2 - j1) for tag, i1, i2, j1, j2 in ops if tag != "equal")
    errs = [abs(hyp[matched[i]]["s"] - ref[i]) for i in range(len(script)) if ref[i] is not None and i in matched]
    out = {"script_words": len(script), "hyp_words": len(hyp), "matched": len(matched),
           "wer": round(edits / len(script), 3), "timed_pairs": len(errs)}
    if errs:
        errs.sort()
        out.update({"median_s": round(statistics.median(errs), 3), "p90_s": round(errs[int(0.9 * (len(errs) - 1))], 3),
                    "max_s": round(errs[-1], 3), "within_0.1": round(sum(e <= 0.1 for e in errs) / len(errs), 3),
                    "within_0.25": round(sum(e <= 0.25 for e in errs) / len(errs), 3)})
    out["misheard"] = [(" ".join(script[i1:i2]), " ".join(hyp_words[j1:j2])) for tag, i1, i2, j1, j2 in ops if tag != "equal"]
    print(json.dumps(out, ensure_ascii=False))
