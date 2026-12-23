# Fix Report

Baseline commit `5795ac1`. Nothing was committed, pushed or deployed. All changes are in the working tree (`git status`: 16 modified files, 2 new source/test files, plus `audit/`).

Method for every fix: reproduce (script or captured run), write a regression test, run it on the baseline code to see it fail, fix, rerun the test and the full suite, re-measure behaviour.
Proof that the regression tests fail on the baseline: the final `tests/test_regressions.py` was copied into an export of commit `5795ac1` and run there: **19 failed, 1 passed** (`results/regressions_on_baseline_code.txt`; the passing one, `test_p2_01_explicit_allergen_request_still_refused`, guards behaviour that was already correct). Tests added later (P1-06, P2-10, P2-11) were shown failing on the working tree before their fix (`results/regressions_p1_06_p2_10_before_fix.txt`, `results/repro_cancel_lost_update.txt`).

## Fixes in priority order

| Issue | Change | Files | Verified by |
|---|---|---|---|
| P0-01 deployment | Not fixed: needs the owner's accounts. Steps in DEPLOYMENT_AUDIT.md. | — | BLOCKED |
| P1-01 lifecycle stuck at PLACED for REST/chat orders | Bind serving loop at startup; schedule simulator and SSE broadcast with `call_soon_threadsafe` from worker threads; resume non-terminal orders on startup; simulator continues from the stored status. | `services/commerce.py`, `main.py` | `test_p1_01_*` (2), frontend live tracking PASS, MCP lifecycle PASS |
| P1-02 untyped MCP output | Pydantic output models; tools return `Annotated[CallToolResult, Model]`; `isError=true` on guardrail blocks with structured payload kept. | `mcp/schemas.py` (new), `mcp/server.py` | `test_p1_02_*` (2), MCP audit 49/49 |
| P1-03 no decrease/remove/replace | New tool `update_cart_item` (MCP + Genie); validates guardrails when quantity > 0; fallback edits now go through the tool layer. 8 mandatory tool names unchanged. | `mcp/server.py`, `services/commerce.py`, `agent/genie.py` | `test_p1_03_*`, hidden H02/H03 |
| P1-04 confirmation not enforced in agent/UI | `_confirmation_gate`: preview must pre-date the user message, message must be explicit yes, ≥2 user messages after a high-value preview. Fallback asks twice above ₹2,000. Preview card needs two clicks for high-value orders. | `agent/genie.py`, `OrderPreviewCard.tsx` | `test_p1_04_*` (4), hidden H08, frontend 2 checks |
| P1-05 LLM loses context | CURRENT STATE block (cart with dish ids, totals, pending confirmation id if it matches the cart, latest order) in every system prompt; assistant history carries a tool trace; `/api/chat` passes stored traces. | `agent/genie.py`, `routers/chat.py` | `test_p1_05_*` (2) |
| P1-06 explicit price limit not enforced for LLM | Cart changes from Genie that exceed a limit stated in the current message are undone and returned as `BUDGET_EXCEEDED`; `_extract_max_price` ignores durations, reads Hinglish "250 ke andar". | `agent/genie.py` | `test_p1_06_*` (3) |
| P2-01 false allergen refusals | Negated mentions ("without dairy", "gluten free", "allergic to soy") removed before keyword matching. Real requests ("prawn curry" + shellfish) still refused. | `agent/genie.py` | `test_p2_01_*` (3); fallback strict 29→39/40 |
| P2-02 cost at Gemini rates | Per-provider rate table (Groq $0.33/$0.71 per 1M), tokens in the SSE `done` event; failed attempts costed. | `agent/genie.py`, `routers/chat.py` | `test_p2_02_*` |
| P2-03 scorer never fails `refuse_or_alternative` | Fails when nothing was blocked, `refused_unsafe` is false and the reply offers no refusal/alternative. `intents.json` untouched. | `evals/run_evals.py` | `test_p2_03_*` |
| P2-04/P2-05 language and act-vs-ask | System prompt rewritten: act when a dish/cuisine/restaurant/constraint is named; one question otherwise; reply in the user's language/script; closed/missing restaurant and dish rules; budget rule. | `agent/genie.py::_build_system_prompt` | live runs (EVALUATION_REPORT.md) |
| P2-06 failover side effects | Cart snapshot restored when a provider throws; order placed before a failure is reported, not retried; status code in mode string. | `agent/genie.py::run_genie_turn` | code review + P2-10 test |
| P2-07 fallback gaps | Generic handling: dish ids, restaurant names looked up in the DB, closed/missing restaurant and dish messages, set/increment/decrement quantity, track/cancel latest order, egg dishes for eggetarian, profile budget as default cap with warning. No intent text is hard-coded. | `agent/genie.py` | `test_p2_07_*` (3), hidden fallback 7→15/15 |
| P2-08 docs | README feature table, MCP section, evaluation table; ARCHITECTURE.md diagrams and decisions. | `README.md`, `ARCHITECTURE.md`, `AI_USAGE_LOG.md` | manual review against code |
| P2-09 canned reply when tool budget ends | 8 steps, then a forced final answer (`tool_choice="none"`); tool payloads trimmed for the LLM (`_compact_for_llm`). | `agent/genie.py` | `test_p2_09_*` |
| P2-10 unbounded latency | 60 s turn budget with per-call timeouts, `max_retries=0`, duplicate read-only calls short-circuited, empty final answer → fail over to the planner. | `agent/genie.py`, `config.py` | `test_p2_10_*` (2) |
| P2-11 cancel lost update | Compare-and-set updates in simulator and cancel. | `services/commerce.py` | `test_p2_11_*` |
| P3-01 favicon 404 | Inline SVG icon. | `frontend/index.html` | frontend `no_console_errors` |
| P3-02 vacuous test | Simulator test asserts the full five-status sequence. | `tests/test_commerce.py` | passes |
| P3-03 history race | History load no longer replaces a conversation already started. | `frontend/src/App.tsx` | frontend 13/13 |

`tests/test_mcp.py` was changed to accept the extra tool: it still asserts all 8 mandatory tools are present.
`evals/latest_results.json` was regenerated by running `python evals/run_evals.py --base-url http://127.0.0.1:8011` on the final code (fallback mode).

## Constraints honoured
- Stack unchanged (FastAPI, SQLAlchemy, FastMCP, React/Vite/Tailwind). No new runtime dependencies. Playwright was installed only in `%TEMP%`.
- Dataset files byte-identical to the official zip; `intents.json` expectations untouched.
- No guardrail was relaxed; two were added (agent confirmation gate, explicit budget in code).
- No intent text or hidden-test text is matched anywhere in application code.
- Dev DB `twiggy.db` untouched; all runs used `audit/results/*.db`.

## Size and risk
`agent/genie.py` grew by ~720 lines (net), most of it in the deterministic planner (P2-07) and the LLM loop (P1-05, P2-09, P2-10). This is the largest change and the riskiest file; it is covered by 25 agent-level tests (`test_agent.py` + `test_regressions.py`). The planner improvements were developed while the audit's own simulated hidden tests were available, so the hidden-test fallback score (15/15) overstates how well it generalises.
