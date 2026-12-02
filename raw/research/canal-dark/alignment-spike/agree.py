"""Agreement between two word-timed instruments on the script words both of them heard.

usage: agree.py <script.txt> <a palavras.json> <b palavras.json>
"""
import difflib
import json
import statistics
import sys

from analyse import norm, tokens  # noqa: E402  (same normalisation as analyse.py)


def starts(script, path):
    hyp = [h for h in json.load(open(path, encoding="utf-8")) if norm(h["w"])]
    sm = difflib.SequenceMatcher(a=script, b=[norm(h["w"]) for h in hyp], autojunk=False)
    out = {}
    for a, b, n in sm.get_matching_blocks():
        for k in range(n):
            out[a + k] = hyp[b + k]["s"]
    return out


script = tokens(open(sys.argv[1], encoding="utf-8").read())
a, b = starts(script, sys.argv[2]), starts(script, sys.argv[3])
d = sorted(abs(a[i] - b[i]) for i in a.keys() & b.keys())
print(json.dumps({"both_heard": len(d), "median_s": round(statistics.median(d), 3),
                  "p90_s": round(d[int(0.9 * (len(d) - 1))], 3), "max_s": round(d[-1], 3),
                  "within_0.25": round(sum(x <= 0.25 for x in d) / len(d), 3)}))
