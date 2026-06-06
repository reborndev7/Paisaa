# Expense Tracker

Self-hostable, multi-user personal finance app.

- Sign in with Google
- Per-user **encrypted** SQLite database (one file per user, AES-256-GCM on
  sensitive fields)
- Track expenses, income, recurring payments, loans, mutual funds, stocks
- Optional AI assistant (Grok primary, Ollama fallback) for natural-language Q&A over your data
- Free to use, free to deploy — Vercel for the frontend, Railway for the
  backend

> Live data never leaves your server. Sensitive columns (descriptions,
> contact names, fund names, AI reports) are encrypted at the application
> layer using a per-user data key, itself wrapped with your server's
> `KEY_ENCRYPTION_KEY`.

---

## Architecture

```
┌──────────────────────────┐         ┌───────────────────────────────┐
│  Frontend (React, Vite)  │ ◀────── │  Backend-for-Frontend (Express)│
│  Vercel                  │         │  Railway (Docker)              │
└──────────────────────────┘         │  • Google OAuth                │
                                     │  • Session cookies (httpOnly)  │
                                     │  • Per-user SQLite             │
                                     │  • AES-GCM field encryption    │
                                     └──┬─────────────────────────────┘
                                        │  X-Internal-Token
                                        ▼
                                     ┌────────────────────────────────┐
                                     │  Python AI/analytics service   │
                                     │  Railway (Docker)              │
                                     │  • FastAPI                     │
                                     │  • yfinance, pandas, scipy     │
                                     │  • LLM gateway (Grok → Ollama) │
                                     └────────────────────────────────┘
```

---

## Quick start (local dev)

Requirements: Node 22+, Python 3.12+, (optional) [Ollama](https://ollama.com).

```bash
cp .env.example .env
# Fill in KEY_ENCRYPTION_KEY, INTERNAL_API_TOKEN, GOOGLE_CLIENT_ID,
# GOOGLE_CLIENT_SECRET. See "Configuration" below.

npm run setup    # installs all three sub-projects
npm run dev      # single-port mode: BFF serves frontend on 3001 + Python (8000)
# npm run dev:hmr  # optional: Vite HMR mode (3001 + 5173 + 8000)
```

Open <http://localhost:3001>.

### Generating secrets

```bash
openssl rand -hex 32     # → KEY_ENCRYPTION_KEY
openssl rand -hex 32     # → INTERNAL_API_TOKEN
```

### Google OAuth setup

1. Go to **Google Cloud Console → APIs & Services → Credentials**.
2. Create an **OAuth Client ID** of type **Web application**.
3. Authorized JavaScript origins:
   - `http://localhost:3001` (single-port dev)
   - `http://localhost:5173` (only if using `npm run dev:hmr`)
   - your production frontend URL
4. Authorized redirect URIs:
   - `http://localhost:3001/api/auth/google/callback` (dev)
   - `https://your-bff.example.com/api/auth/google/callback` (prod)
5. Copy the client ID + secret into `.env`.

---

## Production deployment

### Backend on Railway

The BFF and the Python service deploy as **two separate services** in one
Railway project. Each ships from its own Dockerfile under `bff/` and
`backend/`. Connect the repo, create two services pointing at those folders,
and add the environment variables below.

**BFF service env vars:**

| Variable                | Value |
| ----------------------- | ----- |
| `NODE_ENV`              | `production` |
| `DATA_DIR`              | `/data` (with a Railway volume mounted at `/data`) |
| `KEY_ENCRYPTION_KEY`    | 64 hex chars |
| `INTERNAL_API_TOKEN`    | 64 hex chars |
| `GOOGLE_CLIENT_ID`      | from Google Cloud |
| `GOOGLE_CLIENT_SECRET`  | from Google Cloud |
| `GOOGLE_REDIRECT_URI`   | `https://<bff>.up.railway.app/api/auth/google/callback` |
| `FRONTEND_URL`          | `https://<frontend>.vercel.app` |
| `ALLOWED_ORIGINS`       | `https://<frontend>.vercel.app` |
| `PYTHON_BACKEND_URL`    | `http://<python-service>.railway.internal:8000` |
| `TRUST_PROXY`           | `1` |

**Python service env vars:**

| Variable               | Value |
| ---------------------- | ----- |
| `INTERNAL_API_TOKEN`   | same as the BFF |
| `BFF_ORIGINS`          | `https://<bff>.up.railway.app` |
| `GROK_API_KEY`         | optional, enables Grok as primary LLM |
| `GROK_MODEL`           | optional, default `grok-3-mini` |
| `GROK_BASE_URL`        | optional override (default `https://api.x.ai/v1`) |
| `OLLAMA_BASE_URL`      | optional, points to your Ollama instance |

Attach a **Railway volume** to the BFF service at `/data` — that's where the
master DB and every per-user SQLite file live.

### Frontend on Vercel

```bash
# In Vercel project settings:
Framework preset:  Vite
Root directory:    frontend
Build command:     npm run build
Output directory:  dist
```

Set the env var `VITE_BFF_URL=https://<bff>.up.railway.app` and deploy.

### Docker compose (local prod test)

```bash
docker compose up --build
```

Same image you'd ship to Railway. SQLite data lives in the `bff_data` named
volume.

---

## Security model

| Threat | Mitigation |
| ------ | ---------- |
| XSS | helmet CSP locks `script-src` to `'self'`; user-supplied text is sanitised with DOMPurify before storage; React's default escaping for everything else; the one `dangerouslySetInnerHTML` path (MemeBot) escapes all HTML metacharacters before adding only `<strong>`. |
| CSRF | Session cookies set `SameSite=None; Secure` in production (frontend and BFF are on different sites). The Google OAuth flow uses a one-time `state` parameter that's verified against the master DB on callback. |
| Server-stolen data at rest | Per-row AES-256-GCM on sensitive columns. The KEK lives in env, never in the DB. Steal a DB file alone and you get ciphertext. |
| Tenant isolation | Every authenticated request resolves a per-user SQLite file by `req.user.id`. There is no shared row store between users. |
| Direct attacks on the Python backend | `InternalTokenMiddleware` rejects every request without the matching `X-Internal-Token` header. |
| Brute force / abuse | `express-rate-limit` (default 300 req/15 min globally, 20/min for AI). |
| Cookie hijack via JS | All session cookies are `HttpOnly`. |
| User-deletion exposure | Deleting from `users` cascades to sessions. To complete a deletion, also delete `<DATA_DIR>/users/<userId>.db`. |

### Encryption key rotation

If `KEY_ENCRYPTION_KEY` leaks:

1. Generate a new key.
2. For each row in `users`, unwrap `wrapped_dek` with the OLD key, then
   re-wrap with the NEW key and update the row.
3. Update env. No per-user row needs to be touched.

(A migration script is intentionally not provided — write one tailored to
your audit/rollback requirements before running it.)

---

## Configuration reference

See `.env.example` for every variable. Highlights:

- `KEY_ENCRYPTION_KEY` — **required**. Server master key.
- `INTERNAL_API_TOKEN` — **required**. BFF ↔ Python shared secret.
- `GOOGLE_*` — required for sign-in.
- `ALLOWED_ORIGINS` — comma-separated. Must include your frontend URL in prod.
- `DATA_DIR` — where SQLite files live.
- `GROK_API_KEY` — optional. If set, Grok is used first for AI calls.
- `GROK_MODEL` / `GROK_BASE_URL` — optional Grok model + endpoint overrides.
- `OLLAMA_*` — optional local fallback when Grok is unavailable or errors.
- `CATEGORY_SYNONYMS` — optional JSON to customise the AI assistant's
  keyword → category mapping.

---

## Project layout

```
.
├── frontend/      React + Vite SPA  (deploys to Vercel)
├── bff/           Express BFF       (deploys to Railway)
│   ├── db/        master.db + per-user SQLite factory + schema
│   ├── middleware/  auth, security, validation, error handler
│   ├── routes/      expenses, income, loans, investments, analytics, ai, auth, …
│   └── services/    encryption helper, running-balance, chat-context, xlsx I/O
├── backend/       FastAPI service   (deploys to Railway)
│   ├── routers/     ai, analytics, investments
│   └── services/    llm dispatcher, grok_client, ollama_client, stock_prices, groww scraper
├── data/          local SQLite files (gitignored)
└── docker-compose.yml
```

---

## License

MIT — see [LICENSE](./LICENSE).
