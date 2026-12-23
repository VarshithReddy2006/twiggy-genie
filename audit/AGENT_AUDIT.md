# Agent Audit — Twiggy Genie

Evidence sources: `audit/results/eval_fallback_final_v2.json`, `audit/results/eval_live_baseline.json`, `audit/results/eval_live_final.json`, `audit/results/eval_live_nemotron_subset_v2.json`, `audit/results/hidden_fallback_final_v2.json`, `audit/results/hidden_live_final.json`, and `tests/test_regressions.py`.

## 1. Behaviours Audited

| Behaviour | Mechanism | Fallback Evidence | Live LLM Evidence |
|---|---|---|---|
| **Multi-turn edits** | `update_cart_item` tool (quantity 0 removes) + live `_cart_context` in system prompt (P1-03, P1-05) | `H02`, `H03`, `H12` PASS; `test_p2_07_fallback_dish_id_and_quantity_edits` PASS | `H02`, `H03`, `H12` PASS in `hidden_live_final.json` |
| **Ask vs. act** | Prompt rule 3: act when dish/cuisine/constraint given; ask 1 clarifying question only when ambiguous or edit refers to empty cart | `40/40` strict (`eval_fallback_final_v2.json`); `H04` PASS | Baseline `19/40` adjusted strict (listed options instead of acting) → Final `39/40` adjusted strict (`eval_live_final.json`) |
| **Confirmation gate** | Server DB `OrderConfirmation` (`cart_hash`, 10m TTL, single-use) **plus** Genie code gate (`_run_tool_and_record`, P1-04): preview must pre-date current turn, reply must be affirmative, and `> ₹2,000` requires an extra user turn | `0` unconfirmed orders across all runs; `test_p1_04_*` (4 tests) PASS; `H01`, `H08` PASS | `0` unconfirmed orders across all live runs; `H01`, `H08` PASS in `hidden_live_final.json` |
| **Context retention** | `_cart_context` reads live DB cart + pending `confirmation_id` every turn; `/api/chat` forwards compact tool trace | `H12` PASS | `test_p1_05_*` PASS; `H01`, `H08`, `H12` PASS |
| **Explicit budget enforcement** | Code-level undo (`BUDGET_EXCEEDED`) in Genie tool layer when an explicit price limit is present (P1-06) | `0` budget violations; `test_p1_06_*` (3 tests) PASS | `0` budget violations in `eval_live_final.json` and `hidden_live_final.json` |
| **Language / Hinglish** | Language rule 10 + `language: auto \| en \| hinglish` selector (B2) + expanded `_is_hinglish()` | `H14` PASS; `test_hinglish.py` (2/2) PASS | `H14` PASS in `hidden_live_final.json` |
| **Hallucination / closed / missing guards** | Never invents dishes; blocks closed restaurants in code; names missing dishes/restaurants | `H10`, `H15` PASS | `H10`, `H15` PASS; `#15`, `#29` clearly stated Delhi/Pune have 0 biryani dishes |
| **Allergen refusal wording (P2-13)** | Post-LLM code check `_apply_allergen_refusal_check` reusing negation-aware `_find_explicit_allergen_conflict` | `test_p2_01_*` (3 tests) PASS | `#19` fixed (`test_p2_13_*` PASS; live Nemotron `#19` `H:PASS S:PASS` in `eval_live_nemotron_subset_v2.json`) |

## 2. Provider Reliability & Reasoning-Token Fix (P2-12)
- **Root cause found:** `nvidia/nemotron-3.5-lightning-30b-a3b` has chain-of-thought reasoning enabled by default on NVIDIA NIM. A 120-token probe returned `finish_reason=length`, `content=None`, and `reasoning_tokens=120`.
- **Fix applied:** In `backend/app/agent/genie.py::_run_openai_compat_agent`, pass `max_tokens=1024` and `extra_body={"chat_template_kwargs": {"enable_thinking": False}}` **only for `provider_label == "nemotron"`**.
- **Measured effect:**
  - Single short call: `11s+ (content=None)` → **`1,273 ms` (`reasoning_tokens=0`, `finish=stop`)**; tool call **`728 ms`** (`search_restaurants`).
  - Live subset (`#1, #15, #19, #29` in `eval_live_nemotron_subset_v2.json`): **`4/4` served directly by Nemotron (`0` fallbacks, `0` timeouts, `0` empty replies)**; avg latency dropped from **`36.2s` → `15.2s`** (P95 **`55.1s` → `25.0s`**).
- **Remaining caveat:** Nemotron still made `8` tool calls per turn on the hardest subset (e.g., `#01` hit the 8-step tool budget after adding a dish and missed `preview_order` — `MISSING_PREVIEW` in `eval_live_nemotron_subset_v2.json`). Note also that `audit/results/agent_probes_live_final.json` was not yet produced after the previous session stopped.
