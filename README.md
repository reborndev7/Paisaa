# PAISAA

A personal finance tracker with a website and a native Android app, both backed by one self-hosted server.

- Track expenses, income, self-transfers, recurring payments, loans and splits, mutual funds, stocks, RSUs, FDs and other assets, plus a long-term wealth plan
- **Android app** (Kotlin, Compose Multiplatform): offline queue, cached screens, a pop-up for new payments spotted in bank SMS, and one-tap in-app updates
- **Website** (React): the same data, the same look (glass cards, 3D icons, the PAISAA piggy-bank mascot)
- **AI assistant "Paisaa bolega"**: natural-language questions over your own data, with a meme under each answer
- **Card alerts from Gmail**: an Apps Script forwards bank and credit-card alert emails, which show up as the same add-to-ledger pop-up
- **Private by design**: sign in with Google; one encrypted SQLite database per user (AES-256-GCM on sensitive fields)

> Data stays on your server. Descriptions, names, fund names and AI reports are encrypted at the application layer with a per-user data key, itself wrapped by the server's `KEY_ENCRYPTION_KEY`.

---

## Architecture

```
  Android app (Compose)          Website (React, Vite)
  Bearer session                 HttpOnly cookie session
          \                        /   served by Vercel
           \                      /    (/app/* forwarded to the server)
            v                    v
  ┌──────────────────────────────────────────────┐
  │  Caddy (TLS)  →  BFF (Express)               │   AWS Lightsail, Docker Compose
  │  • Google OAuth (web) + PKCE-style app login │
  │  • per-user encrypted SQLite                 │
  │  • per-user AI / upload / storage limits     │
  │  • email-alert ingest, Android update feed   │
  └───────────────┬──────────────────────────────┘
                  │  X-Internal-Token (private network only)
                  v
  ┌──────────────────────────────────────────────┐
  │  Python service (FastAPI)                    │
  │  • LLM gateway (OpenAI-compatible: Gemini)   │
  │  • yfinance prices, analytics, anomalies     │
  └──────────────────────────────────────────────┘
```

Only Caddy is public (ports 80/443). The BFF and the Python service talk over the Compose network; the Python service rejects any request without the internal token.

---

## Quick start (local dev)

Requirements: Node 22+, Python 3.12+.

```bash
cp .env.example .env      # fill in the secrets, see "Configuration"
npm run setup             # installs frontend, bff and backend
npm run dev               # BFF :3001, Vite :5173, Python :8000
```

Open <http://localhost:5173>. For local work without Google, set `AUTH_DISABLED=1` in `.env`: every request is served as the first user in the local database. The server refuses to start with it under `NODE_ENV=production`.

```bash
openssl rand -hex 32      # KEY_ENCRYPTION_KEY
openssl rand -hex 32      # INTERNAL_API_TOKEN
```

### Google OAuth

In Google Cloud Console → APIs & Services → Credentials, create a **Web application** OAuth client:

- Authorized origins: `http://localhost:5173` and your production website URL
- Redirect URIs: `http://localhost:3001/api/auth/google/callback` and `https://<your-api-host>/api/auth/google/callback`

The Android app signs in through the same client: it opens the Google flow in a Custom Tab and returns via `paisaa://auth`.

> Never delete the Google Cloud project: its OAuth client identifies every user, so a new one would orphan existing accounts.

---

## Android app

Source: `mobile/` (Kotlin 2.1, Compose Multiplatform 1.8, Android minSdk 24 / targetSdk 35). iOS can be added later; all UI and logic live in `commonMain`.

**Build:** CI builds every push to `main` (`.github/workflows/android.yml`). To build locally without Android Studio, use the Android SDK Docker image:

```bash
docker run --rm --platform linux/amd64 -v "$PWD":/w -w /w \
  -e KEYSTORE_PATH=/w/.keys/paisaa-release.p12 -e KEYSTORE_PASSWORD=... -e VERSION_CODE=100 \
  ghcr.io/cirruslabs/android-sdk:35 \
  bash -c 'gradle -p mobile :composeApp:testDebugUnitTest :composeApp:assembleRelease'
```

Release builds are signed with the key in `.keys/` (git-ignored; never commit it). CI reads it from the `ANDROID_KEYSTORE_BASE64` / `ANDROID_KEYSTORE_PASSWORD` secrets.

**In-app updates:** CI uploads each build to the server (`PUT /api/app/release`, guarded by `RELEASE_TOKEN`). The app checks `https://<website>/app/version.json`, which the website forwards to the server, and installs the newer APK over itself. The shareable install link is `https://<website>/app/paisaa.apk`.

**Payment detection (opt-in, Settings):** a receiver reads incoming bank SMS on the phone, parses amount, payee, account and UPI ref, and shows an "add to ledger" pop-up over other apps. Nothing leaves the phone until you tap Add. Missed or ignored payments wait in the Ledger's *To review* list. The parser is covered by unit tests (`commonTest`).

**Offline:** saves made without a connection are queued and synced automatically; reads are cached (15 s freshness) and fall back to the last copy offline.

---

## Email alerts (Gmail)

`docs/gmail-alerts.gs` runs in your own Gmail (script.google.com). Every 5 minutes it forwards matching bank and card alert emails to `POST /api/alerts/ingest` with a personal token from the app's **Settings → Email alerts**. Alerts are stored encrypted and shown in the app as the same pop-up. Keep your real token only in Apps Script, never in the repo copy.

---

## Production deployment

- **Backend:** AWS Lightsail with Docker Compose (`docker-compose.aws.yml`): Caddy for TLS, the BFF, and the Python service. Step-by-step deploy and data-backup instructions are in [`Backend_Deployment.md`](./Backend_Deployment.md).
- **Website:** Vercel, root `frontend`, preset Vite, output `dist`. Set `VITE_BFF_URL` to the API URL. Vercel deploys merges to `main`.
- **Android:** CI on every push to `main` touching `mobile/`; needs the `ANDROID_KEYSTORE_*` and `RELEASE_TOKEN` repo secrets.

---

## Security model

| Threat | Mitigation |
| ------ | ---------- |
| Data at rest stolen | AES-256-GCM on sensitive columns with a per-user key wrapped by the server KEK (env only). Session ids are stored as SHA-256 hashes. |
| Cross-user access | Every request resolves its own SQLite file from the session; no shared row store. |
| XSS | Strict CSP (`script-src 'self'`); DOMPurify on stored text; the only HTML-rendering path escapes everything before adding `<strong>`. |
| CSRF / login CSRF | CORS rejects foreign origins before any route runs (localhost origins only outside production); OAuth `state` is one-time and bound to the browser with a short-lived cookie. |
| App sign-in interception | PKCE-style verifier/challenge; one-time 2-minute codes. |
| Abuse by other accounts | Open sign-up with per-user limits: daily AI quota, AI and upload rate limits, storage cap, upload size cap. Optional `ALLOWED_EMAILS` / `MAX_USERS`. |
| Python service exposure | Not published; every request needs `X-Internal-Token`. Runs as a non-root user. |
| Clickjacking | `frame-ancestors 'none'` + `X-Frame-Options: DENY` on API and website. |
| Brute force | Global API rate limit, stricter limits on AI and app sign-in exchange. |

Full audit and fix log: `docs/SECURITY_AUDIT.md` (kept local, not committed).

### Rotating `KEY_ENCRYPTION_KEY`

For each user, unwrap `wrapped_dek` with the old key, re-wrap with the new key, update the row, then update the env. Per-user data does not need re-encrypting.

---

## Configuration

`.env.example` lists every variable. The essentials:

| Variable | Purpose |
| -------- | ------- |
| `KEY_ENCRYPTION_KEY` | **Required.** 64-hex server master key. |
| `INTERNAL_API_TOKEN` | **Required.** BFF ↔ Python shared secret. |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` / `GOOGLE_REDIRECT_URI` | Google sign-in. |
| `FRONTEND_URL`, `ALLOWED_ORIGINS` | Website origin(s) allowed to call the API. |
| `DATA_DIR` | Where the master and per-user SQLite files live (a persistent volume). |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`, `LLM_FALLBACK_MODELS`, `LLM_REASONING` | Chat LLM. Defaults to Google Gemini's OpenAI-compatible endpoint; blank key falls back to `MEME_API_KEY`. |
| `RELEASE_TOKEN` | Lets CI publish Android updates to the server. |
| `AI_DAILY_LIMIT` (60), `AI_PER_MIN` (10), `UPLOADS_PER_HOUR` (10), `MAX_UPLOAD_MB` (10), `USER_STORAGE_MB` (50) | Per-user guardrails. |
| `ALLOWED_EMAILS`, `MAX_USERS` | Optional: restrict sign-up to a list, or cap the number of accounts. |
| `AUTH_DISABLED` | Local dev only: skip Google sign-in. |

---

## Project layout

```
.
├── frontend/              React + Vite website (Vercel)
├── bff/                   Express API
│   ├── db/                master DB, per-user SQLite factory, schema
│   ├── middleware/        auth, security headers, quotas, validation
│   ├── routes/            expenses, income, loans, investments, wealth, analytics,
│   │                      ai, alerts (email ingest), appRelease (update feed), auth, …
│   └── services/          encryption, running balance, chat context, xlsx import/export
├── backend/               FastAPI service (LLM gateway, prices, analytics)
├── mobile/                Android app (Kotlin, Compose Multiplatform)
│   └── composeApp/src/
│       ├── commonMain/    all screens, data layer, SMS parser, offline queue, cache
│       ├── androidMain/   sign-in, SMS receiver + overlay pop-up, updater, liquid-glass shader
│       └── commonTest/    parser tests
├── docs/                  gmail-alerts.gs (Gmail → alerts script)
├── docker-compose.aws.yml Production stack (Caddy + BFF + Python)
└── Backend_Deployment.md  Lightsail deploy steps
```

---

## License

MIT, see [LICENSE](./LICENSE).
