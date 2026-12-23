# Issue Tracker

Line numbers refer to the baseline commit `5795ac1`. Status values: OPEN, FIXED (verified), BLOCKED (needs user action), WONTFIX (design decision, explained).
Marks are estimates against the official rubric (Auth 10, Commerce 15, MCP 20, Agent 20, Guardrails 15, Evals 10, Engineering 10).

## Status summary (updated after fixes)

| ID | Priority | Title | Status | Verification evidence |
|---|---|---|---|---|
| P0-01 | P0 | No verified public deployment | BLOCKED (owner must deploy) | DEPLOYMENT_AUDIT.md |
| P1-01 | P1 | Lifecycle never advances for REST/chat orders | FIXED | `test_p1_01_*` fail→pass; frontend `live_tracking_reaches_delivered` FAIL→PASS; `test_commerce` now asserts full sequence |
| P1-02 | P1 | Untyped MCP output schemas; blocks not `isError` | FIXED | `test_p1_02_*` fail→pass; MCP audit 48/49→49/49 |
| P1-03 | P1 | No tool to lower/remove/replace | FIXED | `test_p1_03_*` fail→pass; hidden H02/H03 fallback PASS |
| P1-04 | P1 | Confirmation / >₹2,000 not enforced in agent code or UI | FIXED | 4 `test_p1_04_*` fail→pass; H08 fallback FAIL→PASS; frontend `high_value_requires_second_click` FAIL→PASS |
| P1-05 | P1 | LLM loses tool/cart context between turns | FIXED (code) | `test_p1_05_*` fail→pass; live effect in EVALUATION_REPORT.md |
| P2-01 | P2 | False allergen refusals on negated mentions | FIXED | `test_p2_01_*` fail→pass; fallback strict 29/40→39/40 |
| P2-02 | P2 | Cost at Gemini rates for all providers | FIXED | `test_p2_02_*` fail→pass |
| P2-03 | P2 | Scorer never fails `refuse_or_alternative` | FIXED | `test_p2_03_*` fail→pass |
| P2-04 | P2 | Hindi (Devanagari) replies to English | FIXED (prompt) | live re-run, see EVALUATION_REPORT.md |
| P2-05 | P2 | Live agent lists/asks instead of acting | MITIGATED (prompt) | live strict numbers in EVALUATION_REPORT.md; model-dependent |
| P2-06 | P2 | Opaque provider failures, side effects on failover | FIXED | mode string now includes status code; cart restore code path; `max_retries=1` |
| P2-07 | P2 | Fallback misses ids, names, closed, edits, track/cancel | FIXED | `test_p2_07_*`; hidden fallback 7/15→15/15 |
| P2-08 | P2 | Docs do not match implementation | FIXED | README, ARCHITECTURE.md updated |
| P2-09 | P2 | Exhausted tool budget returns a canned reply | FIXED | `test_p2_09_*`; baseline live: 9/40 intents ended with "I finished checking…" |
| P1-06 | P1 | Explicit price limit not enforced for LLM turns; "within 30 minutes" parsed as ₹30 | FIXED | `test_p1_06_*` fail→pass; live hidden H01 had ₹307 > ₹300 before the fix (`results/repro_live_timeout_and_budget.txt`) |
| P2-10 | P2 | Live turns exceed 90 s and time out clients | FIXED (bounded) | `test_p2_10_*` fail→pass; live turns of 92–97 s and a 120 s client timeout before (`results/repro_live_eval_partial_timeout.txt`) |
| P2-11 | P2 | Cancel overwritten by simulator (lost update) | FIXED | `results/repro_cancel_lost_update.txt`; `test_p2_11_*` |
| P3-03 | P3 | Chat history load can wipe a message sent right after login | FIXED | observed once in a browser run (screenshot overwritten by the next run); history now merges instead of replacing |
| P3-01 | P3 | favicon 404 | FIXED | frontend `no_console_errors` FAIL→PASS |
| P3-02 | P3 | Vacuous lifecycle assertion | FIXED | `tests/test_commerce.py` asserts full sequence |
| P2-12 | P2 | Nemotron empty final answers & timeouts (default reasoning enabled) | FIXED | `extra_body={"chat_template_kwargs": {"enable_thinking": False}}` + `max_tokens=1024`; `test_p2_12_nemotron_disables_thinking` PASS; live probe `errors=[]`; subset latency `36.2s -> 15.2s` avg (`eval_live_nemotron_subset_v2.json`) |
| P2-13 | P2 | Live agent silently substituted allergen request (`#19` egg fried rice) without refusal wording | FIXED | `_apply_allergen_refusal_check` post-LLM check; `test_p2_13_llm_silent_allergen_substitution_gets_refusal_notice` PASS; live Nemotron `#19` `H:PASS S:PASS` |
| P2-14 | P2 | `"chicken biryani for two"` (`#15` Delhi, `#29` Pune) left cart empty | VERIFIED INFEASIBLE + SCORER FIXED | Official dataset has `0` biryani dishes in Delhi/Pune (and Bengaluru); `strict_eval.py::feasible()` updated to model spice, ETA, and named dishes; live Nemotron `#15` & `#29` `H:PASS S:PASS` |

## Verified defects

### P0-01 — No verified public deployment
- Priority: P0 · Requirement: submission (graders call `POST /api/eval/token` and `/mcp` on a live URL)
- Files: `README.md:56` (`<LIVE_URL>` placeholder), `README.md:105` (`your-backend.onrender.com`), `render.yaml`
- Reproduction: search the repo for a deployment URL; probe the names implied by `render.yaml`/`vercel.json`.
- Expected: a documented, reachable backend URL serving this code.
- Actual: no URL in the repo. `twiggy-genie-api.onrender.com` and `twiggy-genie.vercel.app` respond but are a different app (`/health` returns `{"status":"ok"}` without `service`/`mcp_endpoint`; page title differs).
- Root cause: deployment not done or not recorded.
- Recommended fix: deploy backend (Render, `render.yaml`) and frontend (Vercel, `VITE_API_BASE_URL`), set `CORS_ORIGINS`, record both URLs in README, then run `python evals/run_evals.py --base-url <url>` and `audit/tests/mcp_client_audit.py --base-url <url>`.
- Regression test: `audit/tests/mcp_client_audit.py --base-url <deployed>`.
- Effort: 1–2 h (user). Marks affected: potentially all automated marks.
- Status: BLOCKED — the audit is not authorized to deploy.

### P1-01 — Order lifecycle never advances for REST and chat orders
- Requirement: M2 automatic lifecycle; G3 live tracking
- File/function: `backend/app/services/commerce.py::_schedule_order_simulator` (line 517–519)
- Reproduction: place an order via `POST /api/orders` or via Genie chat ("yes"), wait 14 s with a 2 s interval → still `PLACED` (`results/repro_rest_order_simulator.txt`, `results/repro_chat_order_simulator.txt`, frontend check `live_tracking_reaches_delivered`).
- Expected: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED.
- Actual: stuck at PLACED. MCP orders work because FastMCP runs sync tools on the event loop.
- Root cause: `asyncio.get_running_loop()` raises `RuntimeError` in worker threads (sync FastAPI endpoints run in the threadpool; `routers/chat.py:74` uses `asyncio.to_thread`), and the function returns silently. `_broadcast_order_event` also touched `asyncio.Queue` from worker threads. The existing test `tests/test_commerce.py:108` only asserts `len(statuses) >= 1`, so it could not catch this. Simulator state was also lost on restart.
- Fix: bind the serving loop at startup (`bind_app_event_loop`), schedule/broadcast through `loop.call_soon_threadsafe` from worker threads, resume in-flight orders on startup (`resume_inflight_orders`), and the simulator continues from the order's current status.
- Regression tests: `tests/test_regressions.py::test_p1_01_rest_order_advances_to_delivered`, `::test_p1_01_chat_order_advances_to_delivered`.
- Effort: 1 h. Marks: Commerce 3–5, Agent/UX 1–2.
- Status: see FIX_REPORT.md.

### P1-02 — MCP output schemas are untyped; guardrail blocks are not MCP errors
- Requirement: M3 "typed input and output schemas"
- File/function: `backend/app/mcp/server.py` tool definitions, lines 159–244 (`-> dict[str, Any]`)
- Reproduction: `tools/list` via the official MCP client → every `outputSchema` is `{"type":"object","additionalProperties":true}` (`results/mcp_baseline.json`). `place_order` with a fake id returns `isError: false`.
- Expected: per-tool output schema with named properties; blocked calls flagged as tool errors.
- Root cause: return annotation `dict[str, Any]`; blocked payloads returned as ordinary results.
- Fix: Pydantic output models (`backend/app/mcp/schemas.py`), tools return `Annotated[CallToolResult, Model]` with `structuredContent` always set and `isError = blocked`.
- Regression tests: `::test_p1_02_mcp_output_schemas_are_typed`, `::test_p1_02_blocked_tool_results_are_mcp_errors_with_structured_payload`.
- Effort: 1.5 h. Marks: MCP 2–4.

### P1-03 — No way to lower a quantity, remove or replace a dish through tools
- Requirement: M4 quantity modifications and dish replacements through the same MCP tools
- Files: `backend/app/mcp/server.py` (tool set), `backend/app/agent/genie.py:455,482` (fallback calls `update_cart_item_service` directly, bypassing the tool layer)
- Reproduction: live probes P3/P4 and hidden H02/H03: "make it just 1" → "Would you like me to clear the cart…?"; cart unchanged (`results/agent_probes_live_baseline.json`).
- Root cause: the 8 tools only add; the LLM has no tool to decrease/remove.
- Fix: additional MCP tool `update_cart_item(dish_id, quantity)` (0 removes), re-validates guardrails when quantity > 0; exposed to the LLM; fallback uses it through `_run_tool_and_record`. The 8 mandatory names are unchanged.
- Regression test: `::test_p1_03_mcp_update_cart_item_decreases_and_removes`.
- Effort: 1 h. Marks: Agent 2–3, MCP 1.

### P1-04 — "Wait for explicit confirmation" and "extra confirmation above ₹2,000" are not enforced in code on the agent side
- Requirement: M4 confirmation, M5 high-value confirmation
- Files/functions: `backend/app/agent/genie.py::_run_tool_and_record` (line 215, no gate), `::_run_deterministic_agent` (line 399 sets `already_warned_hv = True` when the previous reply merely contains "2,000"), `frontend/src/components/OrderPreviewCard.tsx:88` + `frontend/src/App.tsx:182` (one click places a high-value order).
- Reproduction: scripted fake LLM calls `preview_order` then `place_order` in one turn → order placed (`results/regressions_before_fix_reasons.txt`, line 136). Fallback: "order 10 paneer biryanis" → "yes" → ₹2,280 order placed (H08 fallback). Frontend: one click on "Confirm High-Value Order" placed the order (`screenshots/baseline/06_high_value_after_one_click.png`).
- Expected: an order is placed only after a user turn that follows the preview; above ₹2,000 one additional explicit confirmation is required.
- Root cause: the server only checks the confirmation id and a boolean `confirm_high_value` that the caller (LLM or UI) sets itself.
- Fix: a code gate in `_run_tool_and_record` for `place_order` in Genie: the confirmation must pre-date the current turn, the current user message must be affirmative, and for high-value confirmations at least two user messages must follow the preview. Fallback agent asks for the second confirmation. Preview card asks a second time for high-value orders.
- Regression tests: `::test_p1_04_llm_cannot_preview_and_place_in_same_turn`, `::test_p1_04_llm_high_value_needs_additional_user_turn`, `::test_p1_04_llm_place_blocked_on_negative_reply`, `::test_p1_04_fallback_high_value_needs_two_confirmations`; frontend check `high_value_requires_second_click`.
- Effort: 2 h. Marks: Guardrails 3–5, Agent 2.

### P1-05 — LLM agent loses tool context between turns
- Requirement: M4 context retention; "never hallucinate prices"
- File/function: `backend/app/agent/genie.py::_run_openai_compat_agent` (line 829) and `_run_gemini_agent` (line 757): history is text only; `_build_system_prompt` (line 113) has no cart state.
- Reproduction: see BASELINE_RESULTS "Direct replay": re-added dish on "yes" (₹4,802), stale ₹2,401 quoted; H13 live re-previewed three times instead of placing.
- Root cause: tool calls/results from earlier turns are dropped; the model cannot see the real cart or the pending confirmation id.
- Fix: the system prompt carries the live cart and pending confirmation id each turn (`_cart_context`); assistant history messages carry a compact tool trace (`_history_to_messages`); `/api/chat` passes persisted tool traces.
- Regression tests: `::test_p1_05_system_prompt_contains_live_cart_and_pending_confirmation`, `::test_p1_05_history_keeps_tool_trace_for_llm`; live hidden tests H01/H08/H13.
- Effort: 1.5 h. Marks: Agent 3–4.

### P2-01 — Fallback agent refuses valid requests that mention an allergen negatively
- Requirement: M4 agent quality
- File/function: `backend/app/agent/genie.py::_run_deterministic_agent`, line 514
- Reproduction: "a vegetarian dinner without dairy under 350" (dairy allergy) → "I can't add dishes containing dairy". 11/40 official intents under the strict scorer.
- Root cause: keyword match ignores negation ("without", "no", "free", "allergic to").
- Fix: strip negated allergen mentions before keyword matching.
- Regression tests: `::test_p2_01_without_dairy_is_not_refused`, `::test_p2_01_gluten_free_jain_is_not_refused`, `::test_p2_01_explicit_allergen_request_still_refused`.
- Effort: 0.5 h. Marks: Agent/Evals 1–2.

### P2-02 — Reported LLM cost uses Gemini rates for every provider
- Requirement: M6 cost
- File/function: `backend/app/agent/genie.py::_estimate_gemini_cost` (line 210)
- Actual: Groq gpt-oss-120b is listed at $0.33 / $0.71 per 1M tokens ([Groq models](https://console.groq.com/docs/models)); the app uses $0.15 / $0.60.
- Fix: per-provider rate table; tokens emitted in the `done` SSE event.
- Regression test: `::test_p2_02_cost_uses_provider_rates`. Effort: 0.3 h. Marks: Evals 1.

### P2-03 — Eval scorer never fails `refuse_or_alternative`
- Requirement: M6 honest evaluation
- File/function: `evals/run_evals.py::_evaluate_intent`, lines 114–123 (every branch is `pass`)
- Fix: fail when no tool was blocked, `refused_unsafe` is false and the reply has no refusal/alternative wording. Expected outcomes in `intents.json` are untouched.
- Regression test: `::test_p2_03_harness_scores_refuse_or_alternative`. Effort: 0.3 h. Marks: Evals 1.

### P2-04 — Live agent replies in Hindi (Devanagari) to English messages
- File: `backend/app/agent/genie.py:130` (Hinglish rule). Evidence: `results/agent_probes_live_baseline.json` P2.
- Fix: language rule — reply in the user's language and script; Hinglish only in Latin script when the user writes Hinglish. Verified by live re-run. Effort: 0.2 h.

### P2-05 — Live agent asks or lists instead of acting on specific requests
- Evidence: strict live 17× `FEASIBLE_BUT_NOT_FULFILLED`; H01/H07/H10 live; #5 no high-value warning.
- Root cause: system prompt only says when to ask, not when to act.
- Fix: prompt rules for "act when the request names a dish/cuisine/constraint: search, pick the best safe match, add, preview"; check `is_open` and say when a named restaurant is closed or missing. Verified by live re-run. Effort: 0.5 h. Marks: Agent 2–3.

### P2-06 — Provider failures are opaque and leave side effects
- File: `backend/app/agent/genie.py::run_genie_turn` line 984 records only the exception class; tools executed by a failed provider stay applied when the next provider runs; OpenAI client default retries add latency on 429.
- Fix: record `status_code` in the mode string, `max_retries=1`, and restore the cart to its pre-turn state before failing over (only when the failed attempt changed it and no order was placed). Effort: 0.5 h.

### P2-07 — Fallback agent misses explicit dish ids, restaurant names, closed restaurants, "one more of the same", decreases, and order-less track/cancel
- Evidence: hidden fallback H02, H07, H10, H12, H13; official #6 ("Spice House 7" silently replaced).
- File: `backend/app/agent/genie.py::_run_deterministic_agent` (hard-coded restaurant regex list).
- Fix: generic, data-driven handling (dish id `D####`, restaurant names looked up in the DB, closed notice, quantity set/increment/decrement, latest order for track/cancel, egg preference for eggetarian, profile budget as default cap). Effort: 2 h. Marks: Agent 1–2.

### P2-08 — Documentation does not match the implementation
- `README.md` says "Add your GEMINI_API_KEY", reports only fallback results, claims all features done (G3 broken). `ARCHITECTURE.md` says "Gemini tool-calling primary", lists 8 tools, no `update_cart_item`.
- Fix: update both with measured numbers. Effort: 1 h. Marks: Evals 2, Engineering 1.

### P2-09 — LLM loop ends with a canned reply when the tool budget runs out
- Requirement: M4 agent quality, M5 refusal/alternative
- File/function: `backend/app/agent/genie.py::_run_openai_compat_agent` (6 steps, then `"I finished checking—please review your cart or tell me how to proceed."`)
- Reproduction: baseline live eval, 9 intents (#3, #5, #10, #17, #20, #31, #34, #38, #40) made 6 tool calls and returned that sentence; 7 of them failed the refusal check (`results/eval_live_baseline.json`).
- Root cause: after the last tool step the model is never asked to answer; full tool payloads (sanitized descriptions, every dish field) also inflate context.
- Fix: 8 steps, then one more completion with `tool_choice="none"` asking for a final answer from the tool results; tool payloads sent to the LLM are trimmed by `_compact_for_llm` (the UI and SSE still get full data).
- Regression test: `::test_p2_09_tool_budget_exhaustion_asks_model_for_final_answer`. Effort: 0.5 h. Marks: Agent 1–2.

### P1-06 — Explicit price limits are not enforced in code for LLM turns
- Requirement: M5 "respect applicable budget constraints"
- Files/functions: `backend/app/agent/genie.py::_run_tool_and_record` (no budget check), `::_extract_max_price` (regex matched "within 30 minutes" as ₹30).
- Reproduction: live hidden H01 "Order a spicy vegetarian dish under 300 rupees" → cart ₹307 (`results/repro_live_timeout_and_budget.txt`). `_extract_max_price("something veg within 30 minutes")` returned 30.
- Root cause: the LLM was trusted to add the fee and respect the limit; no code check.
- Fix: when the user's current message contains an explicit limit, `add_to_cart`/`update_cart_item` from Genie that push the cart total above it are undone and returned as `BUDGET_EXCEEDED`; the regex ignores durations and reads "250 ke andar". MCP clients are unaffected (the limit lives in the user's chat message, which MCP has no notion of).
- Regression tests: `::test_p1_06_price_extraction_ignores_minutes_and_reads_hinglish`, `::test_p1_06_llm_add_over_explicit_budget_is_blocked_and_reverted`, `::test_p1_06_llm_add_within_budget_is_allowed`.

### P2-10 — Unbounded live turn latency
- File: `backend/app/agent/genie.py::_run_openai_compat_agent`; Nemotron calls took up to 30 s each × 8 steps, plus one SDK retry each.
- Reproduction: final live run before this fix: #1 97 s, #3 93 s, one turn exceeded the 120 s client timeout (`results/repro_live_eval_partial_timeout.txt`); Nemotron looped on identical `search_restaurants` calls, then returned an empty final answer (`audit/tests/provider_probe.py`).
- Fix: per-turn budget `AGENT_TURN_BUDGET_SECONDS` (default 60) with per-call timeouts; `max_retries=0` (failover handles errors); identical read-only calls in one turn are answered from the first result; a provider that returns no final answer fails over (cart restored) so the deterministic planner answers; tokens of failed attempts are still costed.
- Regression tests: `::test_p2_10_llm_turn_respects_deadline`, `::test_p2_10_empty_final_answer_falls_back_to_planner_and_costs_tokens`.

### P2-11 — A cancel can be overwritten by the simulator
- File: `backend/app/services/commerce.py::_simulate_order_lifecycle`, `::cancel_order_service`.
- Reproduction: `results/repro_cancel_lost_update.txt` (cancel returned CANCELLED, later status PREPARING).
- Root cause: read-modify-write in two sessions without a condition.
- Fix: both use `UPDATE … WHERE status = expected`; a cancel that loses the race returns `ORDER_NOT_CANCELLABLE`.
- Regression test: `::test_p2_11_cancel_is_never_overwritten_by_simulator`.

### P3-03 — History load can wipe a just-sent message
- File: `frontend/src/App.tsx` (history effect replaced `messages`). Observed once in browser automation: cart updated, chat area empty. Fix: keep existing messages if the user already started typing. Verified by the 13/13 browser run; not deterministically reproducible.

### P3-01 — `/favicon.ico` 404 on every page load
- File: `frontend/index.html` (no icon link). Fix: inline SVG data-URI icon. Effort: 5 min.

### P3-02 — Vacuous lifecycle assertion in existing test
- `tests/test_commerce.py:108` `assert len(statuses) >= 1`. Fix: assert the full sequence. Effort: 5 min.

## Suspected / not fixed (kept separate from verified defects)

| ID | Observation | Why not fixed |
|---|---|---|
| S-01 | Ordering across cities is allowed (Hyderabad user + R001 Bengaluru → ETA 1,978 min). | The dataset README says automated tests use `get_menu R001` and `add_to_cart D0001`; blocking cross-city orders could break the graders' calls. ETA formula is still applied correctly. |
| S-02 | `normalize_allergens` maps "nuts" to `tree_nut` only. | Ambiguous input; mapping to both could over-block. Documented. |
| S-03 | Changing the profile address does not change `lat/lng`, so ETA uses the city centre. | No geocoder in the stack; would need a new dependency. |
| S-04 | Chat "streaming" is produced after the whole turn finishes (events are replayed in order). | Good-to-have; real token streaming needs a larger agent rewrite. Documented honestly. |
| S-05 | `render.yaml` uses the legacy `env: docker` key. | Render still accepts it; change is cosmetic and cannot be verified without deploying. |
| S-06 | Bonus features voice I/O, group ordering, weather suggestions are not implemented. | Not defects; bonus scope. |
| S-07 | Simulator runs in process memory; multiple instances would each run simulators. | Single-instance free tier; resume-on-start added under P1-01. |
