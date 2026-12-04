PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id              TEXT PRIMARY KEY,            -- internal uuid
  google_sub      TEXT NOT NULL UNIQUE,        -- Google's stable user id
  email           TEXT NOT NULL,
  email_verified  INTEGER NOT NULL DEFAULT 0,
  name            TEXT,
  picture_url     TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  last_login_at   TEXT,
  -- Per-user data-encryption key, wrapped with KEY_ENCRYPTION_KEY (AES-256-GCM)
  wrapped_dek     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id            TEXT PRIMARY KEY,              -- opaque session id
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at    TEXT NOT NULL,
  user_agent    TEXT,
  ip_hash       TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_user    ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS oauth_states (
  state         TEXT PRIMARY KEY,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  redirect_to   TEXT
);

-- Native-app sign-in handoff (PKCE-style). The app opens /api/auth/google?app=1
-- with sha256(verifier); the callback stores the user and hands the app a
-- one-time code via paisaa://auth, which /api/auth/app/exchange swaps for a
-- session id only when the matching verifier is presented.
CREATE TABLE IF NOT EXISTS app_logins (
  state         TEXT PRIMARY KEY,
  challenge     TEXT NOT NULL,
  code          TEXT UNIQUE,
  user_id       TEXT REFERENCES users(id) ON DELETE CASCADE,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Every time an admin decrypts a user's data for support. Append-only: no API deletes rows.
CREATE TABLE IF NOT EXISTS admin_access_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id       TEXT NOT NULL,
  target_user_id TEXT NOT NULL,
  reason         TEXT NOT NULL,
  ip_hash        TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_admin_log_target ON admin_access_log(target_user_id);
