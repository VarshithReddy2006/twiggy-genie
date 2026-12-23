# Regression Results

Full suite evidence: `audit/results/final_pytest_v2.txt` (**58 passed, 0 failed, 2 deprecation warnings, 56.75s**).
Baseline-export verification (`audit/results/regressions_on_baseline_code.txt`): 19 of the original 20 regression tests failed on commit `5795ac1` before fixes.

## 1. Regression Test Inventory (`tests/test_regressions.py` + Bonus Tests)

| Group | Tests | Status |
| :--- | :--- | :---: |
| **P1-01** Order simulator runs from REST & chat worker threads | `test_p1_01_rest_order_advances_to_delivered`, `test_p1_01_chat_order_advances_to_delivered` | PASS |
| **P1-02** Typed MCP output schemas & `isError` on blocks | `test_p1_02_mcp_output_schemas_are_typed`, `test_p1_02_blocked_tool_results_are_mcp_errors_with_structured_payload` | PASS |
| **P1-03** `update_cart_item` lowers/removes items | `test_p1_03_mcp_update_cart_item_decreases_and_removes` | PASS |
| **P1-04** Agent confirmation & `> ₹2,000` second-turn code gate | 4 tests (`same_turn`, `high_value_needs_additional_user_turn`, `negative_reply`, `fallback_high_value_needs_two_confirmations`) | PASS |
| **P1-05** Live cart & tool trace retention across turns | 2 tests (`system_prompt_contains_live_cart_and_pending_confirmation`, `history_keeps_tool_trace_for_llm`) | PASS |
| **P1-06** Explicit price limit enforced in code for LLM turns | 3 tests (`ignores_minutes_and_reads_hinglish`, `over_explicit_budget_is_blocked_and_reverted`, `within_budget_is_allowed`) | PASS |
| **P2-01** Negated allergen mentions not falsely refused | 3 tests (`without_dairy`, `gluten_free_jain`, `explicit_allergen_request_still_refused`) | PASS |
| **P2-02** Provider-specific cost rates | `test_p2_02_cost_uses_provider_rates` | PASS |
| **P2-03** Harness scores `refuse_or_alternative` | `test_p2_03_harness_scores_refuse_or_alternative` | PASS |
| **P2-07** Data-driven fallback edits, closed, missing, track/cancel | 3 tests (`dish_id_and_quantity_edits`, `closed_and_missing_restaurant`, `track_and_cancel_latest_order`) | PASS |
| **P2-09** Tool budget exhaustion requests grounded final reply | `test_p2_09_tool_budget_exhaustion_asks_model_for_final_answer` | PASS |
| **P2-10** Bounded live turn deadline & empty reply fallback | 2 tests (`llm_turn_respects_deadline`, `empty_final_answer_falls_back_to_planner_and_costs_tokens`) | PASS |
| **P2-11** Cancel never overwritten by simulator | `test_p2_11_cancel_is_never_overwritten_by_simulator` | PASS |
| **P2-12** Nemotron NIM disables reasoning tokens | `test_p2_12_nemotron_disables_thinking` | PASS |
| **P2-13** Post-LLM allergen refusal notice on silent swap | `test_p2_13_llm_silent_allergen_substitution_gets_refusal_notice` | PASS |
| **Bonus B1–B4** Voice, Hinglish, Group Orders, Weather | `test_voice.py` (2), `test_hinglish.py` (2), `test_groups.py` (1), `test_weather.py` (4) | PASS |

## 2. Suite Totals
- **Baseline commit `5795ac1`:** `21 / 21` pytest (`baseline_pytest.txt`)
- **Post-audit + P1-06/P2-09..11:** `47 / 47` pytest
- **Post-bonus + P2-12/P2-13 (`final_pytest_v2.txt`):** **`58 / 58` pytest passed**
- **MCP client audit:** `48/49` baseline → `49/49` (`mcp_final.json`, with `--db` expiry check) · `48/48` (`mcp_final_v2.json`, without `--db`)
- **Browser E2E (`frontend_final.json`):** `9/12` baseline → **`13/13` PASS**
- **Frontend build (`final_frontend_build_v2.txt`):** `tsc -b && vite build` **PASS** (`2.89s`)
