"""Analyse $MID runs (X motor encoder counts per ms).

Input: mid_runs.json (list of {mode, val, dir, run, n, s[]}) as extracted from the Studio
device log (`GET http://127.0.0.1:8765/api/device/log`, lines `[MID:...]` and `[S:...]`).
Usage: python firmware/analysis/analyze_mid.py [mid_runs.json]
"""
import json, sys, os

COUNTS_PER_MM = 94.0  # X, see docs/PROJECT_CONTEXT.md
path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "mid_runs.json")
for r in json.load(open(path)):
    s = r["s"]
    if r["mode"] == 0:
        v = (s[95] - s[50]) / 45.0
        first = next((i for i, x in enumerate(s) if x >= 1), None)
        sl = [s[i + 3] - s[i] for i in range(95)]
        t90 = next((i for i, x in enumerate(sl) if v > 0.5 and x / 3 >= 0.9 * v), None)
        coast = s[-1] - s[r["run"]]
        print(f"val {r['val']} dir {r['dir']:+d} drive {100*(1-r['val']/2400):.1f}%  v={v:.2f} cnt/ms "
              f"({v/COUNTS_PER_MM*1000:.0f} mm/s)  first count {first} ms  90% v at {t90} ms  "
              f"total {s[-1]}  coast after brake {coast} cnt ({coast/COUNTS_PER_MM:.2f} mm)")
    else:
        t8 = next(i for i, x in enumerate(s) if x >= 8)
        print(f"burst val {r['val']} dir {r['dir']:+d}: 8 counts at {t8} ms, final {s[-1]} counts, "
              f"settled at {next(i for i, x in enumerate(s) if x == s[-1])} ms")
