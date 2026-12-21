# AI Usage Log — Twiggy Genie

Transparent log of how AI assistance was used during development, what was verified manually, and engineering bugs caught & fixed.

| Phase / Module | How AI Helped | Verification & Real Fixes Made |
| :--- | :--- | :--- |
| **Phase 0: Setup & Docs** | Drafted PRD, TRD, Architecture Mermaid diagrams, and repo scaffold after inspecting dataset schema and all 40 sample intents. | Verified all 8 prompt injections (`R007, R023, R041, R058, R077, R096, R111, R118`) and 9 closed restaurants directly against `restaurants.json`. |
| **Module 1: DB, Seed & Auth** | Generated SQLAlchemy 2.0 9-table schema, idempotent seed script, bcrypt + JWT auth, and `/api/eval/token`. | Verified `4/4` pytest checks; caught `PyJWT` short-key warning in tests and bumped secret to ≥32 bytes. |
| **Modules 2–3: Commerce & Guardrails** | Generated Haversine ETA, cart/order services, SSE simulator, and centralized `guardrails.py`. | Verified `14/14` pytest checks covering all 7 allergens, all 4 diets, closed restaurants, `confirmation_id` expiry/reuse/cross-user/hash-mismatch, `> ₹2,000` second confirmation, and prompt-injection sanitization. |
| **Module 4: MCP Server (`/mcp`)** | Built `FastMCP` Streamable HTTP server with `MCPBearerAuthMiddleware` and `contextvars` user binding. | Verified `FastMCP.streamable_http_app` source so both `/mcp` and `/mcp/` return HTTP `200` with zero `307` redirect; verified `17/17` pytest checks. |
| **Module 5: Genie Agent** | Built unified Gemini / OpenAI-compat / deterministic fallback tool loop + SSE chat + Hinglish + time-of-day suggestions. | Test suite caught Pune `"paneer biryani"` returning 0 exact hits and collapsing to `10x Gulab Jamun` (`₹1,000`). Added token-by-token query relaxation so `> ₹2,000` triggers properly. |
| **Module 6: 40-Intent Evals** | Built reproducible `evals/run_evals.py` hitting `/api/eval/token` + `/api/chat`. | Baseline Run 1 hit `38/40` (`2` `BUDGET_VIOLATION`s on `#20` & `#34` due to ignoring ₹35 delivery fee in fallback). Fixed fallback to refuse over-budget auto-adds → **`40/40`, `0` violations**. |
| **Module 7: React Frontend** | Built React + Vite + Tailwind 3-panel app with streaming SSE chat, collapsible tool traces, inline Order Preview card, live Cart/Orders SSE tracker, Browse safety inspector, and MCP Connect modal. | Verified via TypeScript strict build (`npm run build`) and live end-to-end check. |
| **Module 8: Deploy Configs** | Added `Dockerfile`, `render.yaml`, `frontend/vercel.json`, and `.env.example` files. | Verified clean git history with zero committed secrets or `.db` files. |
