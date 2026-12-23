# Deployment Audit

## Status: NOT DEPLOYED (P0-01, blocked on the owner)
- No deployment URL appears anywhere in the repository (`README.md` uses `<LIVE_URL>` and `your-backend.onrender.com`).
- `https://twiggy-genie-api.onrender.com` and `https://twiggy-genie.vercel.app` exist but belong to a different app: `/health` returns `{"status":"ok"}` (this repo returns `service` and `mcp_endpoint` too) and the page title is "Twiggy Genie · What sounds good?" (this repo: "Twiggy Genie — Order Food Over MCP").
- Incident: one `POST /api/eval/token` was sent to the Render URL above before that mismatch was confirmed. It created one throwaway eval user there. No other calls were made.

## Configuration review
| Item | Finding |
|---|---|
| `Dockerfile` | python:3.12-slim, installs `backend/requirements.txt`, copies backend/data/evals, honours `$PORT`. OK. |
| `render.yaml` | Docker web service, `/health` check, `JWT_SECRET` generated. `DATABASE_URL`, `GROQ_API_KEY`, `NEMOTRON_API_KEY`, `CORS_ORIGINS` must be set by hand (`sync: false`). Uses legacy `env: docker` key (still accepted). |
| Database | Without `DATABASE_URL` the container uses SQLite inside the container, which resets on every redeploy/restart. Set a Postgres URL (Neon) for persistence; `psycopg2-binary` is already a dependency. |
| CORS | Defaults allow only localhost. Set `CORS_ORIGINS=https://<vercel-app>` on Render. `/mcp` responses add `Access-Control-Allow-Origin: *` itself. |
| Frontend | `frontend/vercel.json` SPA rewrite. Set `VITE_API_BASE_URL=https://<render-app>` at build time. |
| Free-tier sleep | Render free instances sleep; the first request can take ~1 min. Simulator resumes in-flight orders on startup (P1-01 fix). |
| LLM quota | Groq free tier allows 100 requests/day for gpt-oss-120b; one 40-intent eval needs ~120. Nemotron takes over automatically. For judging day, consider `LLM_PROVIDER=nemotron` or a paid Groq tier. |
| Secrets | `.env` is git-ignored; no secrets found in tracked files or audit outputs. |

## Steps for the owner
1. Render: New → Blueprint → this repo; set the four `sync: false` variables; deploy; open `/health`.
2. Vercel: import `frontend/`, set `VITE_API_BASE_URL`, deploy.
3. Add the Vercel origin to `CORS_ORIGINS` on Render.
4. Verify: `python audit/tests/mcp_client_audit.py --base-url https://<render-app> --out audit/results/mcp_deployed.json` and `python evals/run_evals.py --base-url https://<render-app>`.
5. Put both URLs in README.
