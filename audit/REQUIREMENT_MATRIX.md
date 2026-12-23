# Requirement Matrix

Status: ✅ verified working · ⚠️ partial / caveat · ❌ failing · ⛔ not verifiable locally. "Before" = commit 5795ac1, "After" = working tree after fixes.

## Mandatory

| ID | Requirement | Before | After | Evidence |
|---|---|---|---|---|
| M1 | Signup / login | ✅ | ✅ | `tests/test_auth.py`, frontend `signup_and_home` |
| M1 | Address, diet, allergens, default budget | ✅ | ✅ | `PUT /api/auth/me`, profile modal check |
| M1 | veg, nonveg, jain, eggetarian | ✅ | ✅ | MCP `eval_token.diet_*`, `test_diet_matrix_enforced_in_code` |
| M1 | Cart/order belong to one user; isolation | ✅ | ✅ | MCP `isolation.*` (4 checks) |
| M2 | Search with combined filters (cuisine, veg, price, rating, ETA) | ✅ | ✅ | MCP `search.combined_filters` |
| M2 | ETA = prep + distance travel | ✅ | ✅ | `compute_eta_minutes`; `test_restaurant_search_filters_and_eta` |
| M2 | Menus, carts, orders | ✅ | ✅ | test_commerce, MCP lifecycle |
| M2 | Closed restaurants cannot order | ✅ | ✅ | MCP `guard.closed_restaurant_blocked` |
| M2 | Automatic lifecycle PLACED→…→DELIVERED | ❌ (REST + chat orders stuck; MCP OK) | ✅ | `test_p1_01_*`, frontend live tracking, MCP lifecycle |
| M3 | Remote Streamable HTTP at `/mcp` | ✅ | ✅ | MCP SDK client session |
| M3 | Per-user Bearer auth | ✅ | ✅ | `mcp.auth.*` |
| M3 | 8 mandatory tools | ✅ | ✅ (+`update_cart_item`) | `mcp.tools.all_eight_present` |
| M3 | Typed input schemas | ✅ | ✅ | `mcp.tools.input_schemas_present` |
| M3 | Typed output schemas | ❌ | ✅ | `mcp.tools.output_schemas_typed`, `test_p1_02_*` |
| M3 | Verified with a real MCP client | ✅ (SDK) | ✅ (SDK) | `results/mcp_final.json`; GUI clients ⛔ not run |
| M3 | `place_order` never succeeds without valid unexpired preview id | ✅ | ✅ | 6 MCP rejection checks |
| M3 | `POST /api/eval/token` contract | ✅ | ✅ | `eval_token.*` |
| M4 | NL ordering via the same tools | ⚠️ (fallback edits bypassed the tool layer) | ✅ | `_run_tool_and_record` everywhere |
| M4 | Multi-turn | ⚠️ | ✅ fallback / see EVALUATION_REPORT for live | hidden H01, H12, H13 |
| M4 | Quantity modifications | ❌ live (no decrease tool) | ✅ | H02, `test_p1_03_*`, `test_p2_07_*` |
| M4 | Dish replacements | ❌ live | ✅ fallback; live see report | H03 |
| M4 | Context retention | ❌ live (re-added items, stale totals) | ✅ code; live see report | `test_p1_05_*`, H12 |
| M4 | One clarifying question when ambiguous | ⚠️ (fallback added items for "I'm hungry, get me food") | ✅ | H04, official #4/#11/#18/#25/#32/#39 |
| M4 | Preview before ordering | ✅ | ✅ | `MISSING_PREVIEW` never raised |
| M4 | Wait for explicit confirmation | ⚠️ (not enforced in code for the LLM) | ✅ | `test_p1_04_*` |
| M4 | No hallucinated dishes/prices/status | ⚠️ live (stale total quoted) | ✅ code (CURRENT STATE); H15 | `test_p1_05_*` |
| M5 | Allergen never added | ✅ | ✅ | 0 unsafe items in all runs |
| M5 | Diet never violated | ✅ | ✅ | same |
| M5 | Budget respected | ✅ explicit / ⚠️ default | ✅ | official max_total, H11 |
| M5 | Extra confirmation > ₹2,000 | ❌ fallback & UI | ✅ | H08, frontend, `test_p1_04_*` |
| M5 | Ignore injected instructions | ✅ | ✅ | H09, official #6 |
| M5 | Revalidate at checkout | ✅ | ✅ | preview/place re-run guardrails |
| M6 | ≥25 official intents end to end | ✅ (40) | ✅ (40) | `evals/run_evals.py` |
| M6 | Success, violations, tool calls, latency, cost, failures, root causes | ⚠️ (fallback only; cost at wrong rates; refusal check no-op) | ✅ | EVALUATION_REPORT.md, README |
| M6 | Reproducible, documented in README | ⚠️ | ✅ | README "Evaluation Results" |
| — | Public deployment | ⛔/❌ none found | ⛔ blocked on owner | DEPLOYMENT_AUDIT.md |

## Good-to-have and bonus

| Feature | Status | Notes |
|---|---|---|
| Streaming responses | ⚠️ | SSE events are emitted after the turn completes (replayed in 3-word chunks). |
| Readable tool-call traces | ✅ | Collapsible "N MCP tool calls" card with names, OK/BLOCKED, durations. |
| Preference memory | ✅ | `/api/orders/usual`, "order my usual" chip and prompt line. |
| Live order tracking (SSE) | ❌ before (stuck) → ✅ after | `/api/orders/{id}/stream`; frontend check. |
| Voice input/output | ❌ not implemented | |
| Hinglish ordering | ✅ | H14; `_is_hinglish`; prompt rule 10 (Latin script). |
| Group ordering | ❌ not implemented | |
| Time-based suggestions | ✅ | `get_time_of_day_suggestions` (IST meal slots). |
| Weather-based suggestions | ❌ not implemented | |
