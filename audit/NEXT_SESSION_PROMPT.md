# Prompt: finish the Twiggy + Genie audit and fix the remaining defects

Paste everything below into a new session.

---

You are continuing an audit-and-fix job on `c:\VARSHITHREDDY\projects\twiggy-genie` (India AI Open Round 2, "Twiggy + Genie"; deadline December 27, 2026, 11:59 PM IST). The previous session did the baseline audit and most fixes. Read `audit/AUDIT_PROGRESS.md`, `audit/ISSUE_TRACKER.md`, `audit/BASELINE_RESULTS.md` and `audit/FIX_REPORT.md` before doing anything. Do not redo work that is already verified there.

## Rules (unchanged from the original brief)
- Do not commit, push or deploy. Do not modify `data/` (it is byte-identical to the official zip) or the expectations in `data/intents.json`.
- Do not weaken guardrails, hard-code intent or hidden-test text, or manipulate evaluation results.
- Never print, copy or log secret values from `.env`. Redact provider org ids (`org_...`) in any saved output.
- Keep the stack (FastAPI, SQLAlchemy, FastMCP, React/Vite/Tailwind), the 8 mandatory MCP tool names, the API contracts and the UI design. No new runtime dependencies.
- Use only throwaway databases under `audit/results/*.db`; never write `twiggy.db`.
- For every code fix: reproduce, add a regression test to `tests/test_regressions.py`, show it fails before the fix, fix, rerun it and the full suite (`python -m pytest -q -p no:cacheprovider`), re-measure, update `audit/ISSUE_TRACKER.md` with evidence.
- Do not mark anything resolved without a verification artifact. Label fallback results as fallback and live results as live.

## Current state (verified)
- Baseline commit `5795ac1`; working tree holds all fixes (16 modified files + `backend/app/mcp/schemas.py` + `tests/test_regressions.py` + `audit/`).
- `pytest`: 47/47 pass (3 consecutive runs). Final regression file run on an export of the baseline commit: 19 fail / 1 pass (`audit/results/regressions_on_baseline_code.txt`).
- Frontend `npm run build`: pass. Browser automation (`audit/tests/frontend_e2e.cjs`, Playwright in `%TEMP%\pwaudit`, Edge): 9/12 → 13/13.
- MCP real-client audit (`audit/tests/mcp_client_audit.py`): 48/49 → 49/49.
- Official 40 intents, deterministic fallback: harness 40/40 → 40/40; strict 29/40 → 39/40 (#1 has no dish satisfying spicy + ≤₹300 incl. fee + ≤30 min; checker does not model spice/ETA).
- Official 40 intents, live (Groq primary → Nemotron → planner), final run `audit/results/eval_live_final.json`: harness 39/40 (97.5%), strict 36/40 (90.0%), safety violations 0, avg 3.33 tool calls, avg 36.2 s, P95 55.1 s, reported cost $0.0011. Modes: 25 Nemotron, 15 deterministic fallback after Groq 429 (100 requests/day free tier) and Nemotron timeouts/empty final answers. Baseline live: harness 39/40, strict 16/40, avg 18.5 s, P95 36.9 s, $0.0893 (that cost used wrong Gemini rates).
- Remaining live failures: #1 (checker limitation, see above), #15 and #29 "chicken biryani for two" (cart left empty), #19 "egg fried rice please" with egg allergy (no refusal/alternative in reply; harness also fails).
- 15 simulated hidden tests (`audit/tests/simulated_hidden_tests.py`, audit-authored, NOT the judges' tests): fallback 7/15 → 15/15; live baseline 9/15; live final was still running when the session ended (`audit/results/hidden_live_final.json`, H01–H08 had passed). Live agent probes after it: `audit/results/agent_probes_live_final.json`.
- Incident to keep reporting: one `POST /api/eval/token` was sent to `https://twiggy-genie-api.onrender.com` (a different app) before it was identified; one throwaway eval user was created there.

## Step 1 — collect pending results
1. If `audit/results/hidden_live_final.json` and `audit/results/agent_probes_live_final.json` exist, summarize them with `python audit/tests/summarize.py <file>`. If either is missing, start the live server and rerun:
   - `python audit/tests/serve.py --port 8010 --db audit/results/audit_final_live.db` (background)
   - `python -u audit/tests/simulated_hidden_tests.py --base-url http://127.0.0.1:8010 --out audit/results/hidden_live_final.json`
   - `python -u audit/tests/agent_probes.py --base-url http://127.0.0.1:8010 --out audit/results/agent_probes_live_final.json`
2. Before any live run, check Groq quota with `python audit/tests/llm_smoke.py`. Estimate requests first (≈3 LLM calls per turn); Groq's free tier allows 100/day. Stay within it; let failover handle the rest and report the mode split.

## Step 2 — fix the remaining verified defects (in this order)
1. **P2-12 Nemotron empty final answers and timeouts** (15/40 live turns fell back). Reproduce with `audit/tests/provider_probe.py nemotron "I want prawn curry" Chennai nonveg shellfish`. Investigate whether the reasoning model spends its output on reasoning (check `message` fields other than `content`, try an explicit `max_tokens`, and NVIDIA's documented way to turn reasoning off for this model; search the web for the current docs). Fix in `backend/app/agent/genie.py::_run_openai_compat_agent` only for the Nemotron provider. Target: fewer fallbacks and lower latency, measured on the 40 intents.
2. **P2-13 live refusal wording** (#19). When a user explicitly requests a dish containing their allergen and the LLM silently filters, the reply must say it cannot add it and offer a safe alternative. Prefer a code check after the LLM turn (reuse the negation-aware allergen keyword logic in `_run_deterministic_agent`; set `refused_unsafe`) over prompt changes. Add a scripted-fake-LLM regression test like the existing `_scripted_llm` tests.
3. **P2-14 "chicken biryani for two" left unfulfilled** (#15, #29). Inspect the transcripts in `audit/results/eval_live_final.json`, find the root cause (tool arguments, query matching in `search_restaurants_service`, or prompt), fix generically, add a test.
4. **Checker limitation for #1**: extend `strict_eval.py::feasible` to model spice ("spicy" → spice ≥ 4) and ETA ("in N minutes" → prep + travel ≤ N using the app's ETA formula). Apply it to baseline and final result files equally and state that the scorer changed.
5. Low-risk P3 only if time remains. Do not implement bonus features (voice, group ordering, weather).

P0-01 (no deployment) stays BLOCKED: the owner must deploy. Keep the steps in `audit/DEPLOYMENT_AUDIT.md`.

## Step 3 — final regression
Rerun and save under `audit/results/`: full pytest (`final_pytest.txt`), `npm run build` (`final_frontend_build.txt`), MCP audit against a fresh fallback server (`mcp_final.json`), `python evals/run_evals.py --base-url http://127.0.0.1:8011` (fallback; copy `evals/latest_results.json` to `run_evals_official_fallback_final.json`), `strict_eval.py` fallback and live, hidden tests fallback and live, `frontend_e2e.cjs` (rebuild the audit bundle with `VITE_API_BASE_URL=http://127.0.0.1:8011` into `%TEMP%\twiggy_fe_audit_final` and serve it with `npx vite preview --port 5173`). Use `audit/tests/serve.py --no-llm` for the fallback server.

## Step 4 — write the remaining reports
Create or update, using only measured values from `audit/results/`:
- `audit/AGENT_AUDIT.md` (not yet written): multi-turn behaviour, ask-vs-act, confirmation gate, context retention, language, hallucination checks, live vs fallback evidence, probe transcripts.
- `audit/EVALUATION_REPORT.md`: per-intent table for fallback and live (baseline and final), success rates for both scorers, constraint violations, avg tool calls, avg and P95 latency, cost with the rate table, mode split, each failure with root cause.
- `audit/SIMULATED_HIDDEN_TESTS.md`: the 15 scenarios, what each checks, global invariants G1–G4, baseline/final results for fallback and live, and the caveat that they are audit-authored and the planner was improved while they were available.
- `audit/REGRESSION_RESULTS.md`: every regression test with fail-before / pass-after evidence; full-suite runs.
- `audit/FINAL_SCORECARD.md`: rubric (Auth 10, Commerce 15, MCP 20, Agent 20, Guardrails 15, Evals 10, Engineering 10; bonus up to 30), before and after estimates, each score tied to evidence; deployment risk stated separately.
- `audit/FINAL_READINESS_REPORT.md` with the before/after table: core score /100, bonus, tests executed/passed/failed/blocked, official eval success rate (both scorers, fallback and live), hidden tests /15, constraint violations, avg tool calls, avg and P95 latency, cost, P0/P1/P2/P3 counts open, build status, MCP compatibility, submission readiness, remaining issues.
- `audit/EXECUTIVE_SUMMARY.md`: one page.
- Update `README.md` "Evaluation Results" with the measured fallback and live numbers (label each, keep the historical rows, explain the Groq quota and Nemotron failover, link `audit/EVALUATION_REPORT.md`), `ARCHITECTURE.md` for any new code, `audit/REQUIREMENT_MATRIX.md` live cells, `audit/WALKTHROUGH_PREPARATION.md` numbers, and `audit/AUDIT_PROGRESS.md`.

## Step 5 — finish
Verify each deliverable exists and every number in it matches a file in `audit/results/`. Run a secret scan over `audit/` for `gsk_`, `nvapi-`, and `org_` followed by an id. Stop all background servers. Report to the user: what was fixed, the before/after table, what remains open (deployment, live latency, Groq quota), the incident above, and the exact environment variables they need for deployment (`DATABASE_URL`, `JWT_SECRET`, `GROQ_API_KEY`, `NEMOTRON_API_KEY`, `CORS_ORIGINS`, `VITE_API_BASE_URL`).
