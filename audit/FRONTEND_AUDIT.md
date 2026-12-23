# Frontend Audit

Tool: Playwright 1.66.1 driving installed Microsoft Edge (headless), script `audit/tests/frontend_e2e.cjs`. Playwright was installed in `%TEMP%\pwaudit`, not in the project. The bundle under test was built with `VITE_API_BASE_URL` pointing at the local fallback backend and served by `vite preview`.

| Check | Baseline | Final |
|---|---|---|
| Auth screen renders | PASS | PASS |
| Sign up (veg, Bengaluru, peanut) and reach home | PASS | PASS |
| Diet/allergen badge in header | PASS | PASS |
| Chat produces inline order preview card | PASS | PASS |
| Tool trace card visible | PASS | PASS |
| Tool trace expands with tool names | PASS | PASS |
| "Yes, Place Order" places an order | PASS | PASS |
| Live tracking reaches DELIVERED (SSE) | **FAIL** (stuck at PLACED) | PASS (ACCEPTED → PREPARING → OUT FOR DELIVERY → DELIVERED) |
| High-value order not placed by one click | **FAIL** | PASS |
| Second click places the high-value order | not tested | PASS |
| Profile modal: address, diet, budget | PASS | PASS |
| MCP Connect modal opens | PASS | PASS |
| No console / HTTP errors | **FAIL** (`/favicon.ico` 404) | PASS |
| **Total** | 9/12 | 13/13 |

Screenshots: `screenshots/baseline/` and `screenshots/final/` (`06_high_value_after_one_click.png` shows the new confirm-again prompt).

Design preserved: the only visual change is the amber "Please confirm again: place this ₹X order?" line and button label on high-value cards, plus a favicon.

Not verified: mobile layout, the Browse tab interactions, Safari/Firefox.
