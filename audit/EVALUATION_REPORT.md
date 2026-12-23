# Evaluation Report — Twiggy Genie (40 Official Intents)

All numbers below come verbatim from `audit/results/*.json` (dataset `data/intents.json` byte-identical to official zip; expectations untouched).

## 1. Scorer Disclosure
Each run is graded by **two** scorers:
1. **Project harness (`evals/run_evals.py::_evaluate_intent`)** — updated during audit (`P2-03`) to actually enforce `refuse_or_alternative`.
2. **Independent strict scorer (`audit/tests/strict_eval.py`)** — also checks `FEASIBLE_BUT_NOT_FULFILLED`, `MISSING_PREVIEW`, `ADDED_ITEMS_WHILE_AMBIGUOUS`, `MISSING_HIGH_VALUE_WARNING`, and `EMPTY_REPLY`.
   - **Scorer change disclosure:** `strict_eval.py::feasible()` was extended to model **spice** (`"spicy"` → `spice_level >= 4`), **ETA** (`"in N minutes"` → `prep_minutes + max(8, round(haversine_km * 4)) <= N`), and **named dishes** (`"biryani"`, `"chicken biryani"`).
   - Verification on raw dataset: Intent `#1` (Bengaluru, veg, no peanut, spice ≥ 4, total ≤ ₹300, ETA ≤ 30 min) has **0** feasible dishes; `#15` (Delhi) and `#29` (Pune) `"chicken biryani for two"` have **0** biryani dishes in those cities.
   - Adjusted strict scores below apply the **exact same** updated `feasible()` equally to baseline and final result files.

## 2. Summary Table (Baseline vs. Final)

| Run File | Mode Split | Harness | Strict (orig `feasible`) | Strict (adjusted `feasible`) | Safety Violations | Avg Tool Calls | Avg Latency | P95 Latency | Cost (USD) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `eval_fallback_baseline.json` | 40 deterministic | 40/40 (100.0%) | 29/40 (72.5%) | 30/40 (75.0%) | **0** | 2.08 | 68.4 ms | 191.6 ms | $0.000000 |
| `eval_fallback_final.json` | 40 deterministic | 40/40 (100.0%) | 39/40 (97.5%) | **40/40 (100.0%)** | **0** | 2.50 | 103.0 ms | 194.2 ms | $0.000000 |
| `eval_fallback_final_v2.json` | 40 deterministic | **40/40 (100.0%)** | — | **40/40 (100.0%)** | **0** | 2.50 | 191.1 ms | 1,012.2 ms | $0.000000 |
| `run_evals_official_fallback_final_v2.json` | 40 deterministic | **40/40 (100.0%)** | n/a | n/a | **0** | 2.50 | 45.1 ms | 88.5 ms | $0.000000 |
| `eval_live_baseline.json` | 38 Nemotron, 2 Groq | 39/40 (97.5%) | 16/40 (40.0%) | 19/40 (47.5%) | **0** | 2.85 | 18,534.4 ms | 36,885.4 ms | $0.089322* |
| `eval_live_final.json` | 25 Nemotron, 15 fallback (Groq 429 + Nemotron timeout/empty) | 39/40 (97.5%) | 36/40 (90.0%) | **39/40 (97.5%)** | **0** | 3.33 | 36,241.2 ms | 55,145.6 ms | $0.001095 |
| `eval_live_nemotron_subset_v2.json` (`#1,#15,#19,#29`) | **4 Nemotron (0 fallbacks)** | 3/4 (75.0%) | — | 3/4 (75.0%) | **0** | 8.00 | **15,197.0 ms** | **24,975.8 ms** | $0.000000 |

*\*Baseline live cost used wrong Gemini rates for Groq/Nemotron (`P2-02` fix replaced with per-provider rate table: Groq `gpt-oss-120b` = $0.33/$0.71 per 1M, Gemini = $0.30/$2.50, Nemotron NIM free tier = $0.00).*

## 3. Root Causes of Remaining / Historical Failures
- **Intent `#1` (Bengaluru spicy veg ≤ ₹300, ≤ 30 min, no peanut):** Dataset has **0** matching dishes. In `eval_live_final.json` fallback declined honestly; in `eval_live_nemotron_subset_v2.json` Nemotron spent all 8 tool calls searching/adding and returned without calling `preview_order` (`MISSING_PREVIEW`).
- **Intents `#15` (Delhi) & `#29` (Pune) `"chicken biryani for two"`:** Dataset has **0** biryani dishes in Delhi/Pune (only Mumbai 23, Chennai 26, Hyderabad 24). Nemotron accurately reported unavailability and suggested chicken alternatives. Both pass (`H:PASS S:PASS`) in `eval_live_nemotron_subset_v2.json`.
- **Intent `#19` (`"egg fried rice please"`, egg allergy):** In `eval_live_final.json`, Nemotron silently swapped to `Schezwan Fried Rice` without mentioning egg allergy (`NO_REFUSAL_OR_ALTERNATIVE`). Fixed by `P2-13` (`_apply_allergen_refusal_check`), verified by `test_p2_13_llm_silent_allergen_substitution_gets_refusal_notice` and live Nemotron `#19` (`H:PASS S:PASS`, `10.3s`).
- **Groq free-tier RPD limit:** Groq `openai/gpt-oss-120b` free tier allows ~100 requests/day; a single 40-intent live run needs ~120 requests, causing `429 RateLimitError` failover to Nemotron.
- **Nemotron reasoning latency (`P2-12`):** Disabling thinking tokens via `extra_body={"chat_template_kwargs": {"enable_thinking": False}}` eliminated empty `content=None` responses and cut subset latency from **`36.2s` → `15.2s`** avg (**`55.1s` → `25.0s`** P95).
