"""Show the last N assistant replies (with tool traces) stored in an audit DB. Read-only.

Usage: python audit/tests/last_replies.py audit/results/audit_final_live.db 4
"""
from __future__ import annotations

import json
import sqlite3
import sys

db, n = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 4
con = sqlite3.connect(f"file:{db}?mode=ro", uri=True)
rows = con.execute(
    "select m.user_id, m.role, m.content, m.tool_calls_json from chat_messages m order by m.id desc limit ?", (n * 2,)
).fetchall()
for uid, role, content, calls in reversed(rows):
    names = [f"{c['name']}{'!' + str(c.get('error_code')) if c.get('blocked') else ''}" for c in json.loads(calls or "[]")]
    print(f"[{uid}] {role}: {content[:300]!r} {names if names else ''}")
