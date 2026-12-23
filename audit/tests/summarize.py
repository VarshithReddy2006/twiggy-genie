"""Print a compact summary of audit result files. Usage: python audit/tests/summarize.py <file.json> [...]"""
from __future__ import annotations

import json
import sys

for path in sys.argv[1:]:
    d = json.load(open(path, encoding="utf-8"))
    print(f"== {path}")
    if "summary" in d:
        print(json.dumps(d["summary"]))
        for r in d["results"]:
            bad = r.get("strict_violations", r.get("violations", [])) + r.get("harness_violations", [])
            ok = r.get("strict_pass", r.get("pass"))
            if not ok or r.get("harness_pass") is False:
                print(f"  FAIL {r['id']}: {'; '.join(bad)[:220]}")
    elif "checks" in d:
        print(f"{sum(c['pass'] for c in d['checks'])}/{len(d['checks'])} checks")
        for c in d["checks"]:
            if not c["pass"]:
                print("  FAIL", c["check"], str(c.get("detail"))[:200])
    else:
        print({k: v for k, v in d.items() if k != "results"})
        for r in d.get("results", []):
            if not r.get("passed"):
                print(f"  FAIL {r['id']}: {r.get('violations')}")
