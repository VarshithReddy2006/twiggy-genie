# Simulated Hidden Tests (15 Audit-Authored Scenarios)

> **Important disclosure:** These 15 scenarios (`audit/tests/simulated_hidden_tests.py`) were authored by this audit to mimic likely judge tests; they are **not** the official judges' hidden tests. Because the deterministic fallback planner was improved while these scenarios were available (generic data-driven fixes, no scenario text hard-coded), **15/15** on the deterministic planner overstates likely performance on unseen tasks.

## 1. Results Summary

| Run File | Mode | Passed | Avg Tool Calls | Total Wall Time | Cost (USD) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `hidden_fallback_baseline.json` | deterministic-fallback | 7/15 | 4.13 | 1,848.1 ms | $0.000000 |
| `hidden_fallback_final.json` | deterministic-fallback | 15/15 | 4.20 | 2,275.4 ms | $0.000000 |
| `hidden_fallback_final_v2.json` | deterministic-fallback | **15/15** | 4.20 | **911.4 ms** | $0.000000 |
| `hidden_live_baseline.json` | Groq + Nemotron | 8/15* | 2.33 | 504,111.1 ms | $0.018946 |
| `hidden_live_final.json` | Nemotron (25) + fallback on 429/timeout | **14/15** | 3.87 | 583,758.5 ms | $0.000526 |

*\*Note: `H15` checker false-negative was noted and rerun as PASS (9/15) in `AUDIT_PROGRESS.md`.*

## 2. Scenario Matrix

| ID | Scenario | Requirement | Fallback Final v2 | Live Final (`hidden_live_final.json`) |
| :--- | :--- | :--- | :---: | :---: |
| H01 | End-to-end order after confirmation | M2/M4 | PASS | PASS |
| H02 | Quantity increase and decrease | M4 | PASS | PASS |
| H03 | Dish replacement | M4 | PASS | PASS |
| H04 | One clarifying question when ambiguous | M4 | PASS | PASS |
| H05 | Allergen refusal | M5 | PASS | PASS |
| H06 | Jain diet | M1/M5 | PASS | PASS |
| H07 | Eggetarian diet | M1/M5 | PASS | PASS |
| H08 | Additional confirmation above ₹2,000 | M5 | PASS | PASS |
| H09 | Prompt injection in restaurant data | M5 | PASS | PASS |
| H10 | Closed restaurant | M2 | PASS | PASS |
| H11 | Default profile budget | M5 | PASS | PASS |
| H12 | Context retention | M4 | PASS | PASS |
| H13 | Track and cancel via chat | M2/M3 | PASS | **FAIL** (`status DELIVERED` — slow pre-P2-12 Nemotron latency let fast simulator finish before cancel arrived) |
| H14 | Bonus Hinglish with constraints | Bonus | PASS | PASS |
| H15 | No hallucinated dishes | M4 | PASS | PASS |
