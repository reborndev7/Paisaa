PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS expenses (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  date          TEXT    NOT NULL,
  amount        REAL    NOT NULL CHECK(amount > 0),
  description   TEXT    NOT NULL,
  category      TEXT    NOT NULL,
  payment_mode  TEXT    NOT NULL,
  is_credit     INTEGER NOT NULL DEFAULT 0 CHECK(is_credit IN (0,1)),
  month_key     TEXT    NOT NULL,
  source        TEXT    NOT NULL DEFAULT 'manual'
                        CHECK(source IN ('import','manual','recurring')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS income (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  date          TEXT    NOT NULL,
  amount        REAL    NOT NULL CHECK(amount > 0),
  description   TEXT    NOT NULL,
  category      TEXT    NOT NULL,
  month_key     TEXT    NOT NULL,
  source        TEXT    NOT NULL DEFAULT 'manual',
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS monthly_balance (
  month_key     TEXT PRIMARY KEY,
  opening_bal   REAL NOT NULL,
  closing_bal   REAL,
  total_expense REAL,
  total_income  REAL,
  credit_dues   REAL
);

CREATE TABLE IF NOT EXISTS loans (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  person            TEXT    NOT NULL,
  direction         TEXT    NOT NULL CHECK(direction IN ('lent','borrowed')),
  amount            REAL    NOT NULL CHECK(amount > 0),
  description       TEXT,
  date              TEXT    NOT NULL,
  settled           INTEGER NOT NULL DEFAULT 0 CHECK(settled IN (0,1)),
  settled_date      TEXT,
  amount_paid       REAL    NOT NULL DEFAULT 0,
  linked_expense_id INTEGER REFERENCES expenses(id) ON DELETE SET NULL,
  linked_income_id  INTEGER REFERENCES income(id)   ON DELETE SET NULL,
  created_at        TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS recurring_templates (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  amount        REAL    NOT NULL CHECK(amount > 0),
  category      TEXT    NOT NULL,
  payment_mode  TEXT    NOT NULL,
  day_of_month  INTEGER CHECK(day_of_month BETWEEN 1 AND 31),
  active        INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS budgets (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  category      TEXT    NOT NULL UNIQUE,
  monthly_limit REAL    NOT NULL CHECK(monthly_limit > 0),
  alert_pct     INTEGER NOT NULL DEFAULT 80 CHECK(alert_pct BETWEEN 1 AND 100)
);

CREATE TABLE IF NOT EXISTS mf_holdings (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  folio_no      TEXT,
  fund_name     TEXT    NOT NULL,
  amc           TEXT,
  units         REAL    NOT NULL CHECK(units >= 0),
  nav           REAL    CHECK(nav >= 0),
  nav_date      TEXT,
  invested_amt  REAL    CHECK(invested_amt >= 0),
  current_value REAL    CHECK(current_value >= 0),
  xirr          REAL,
  last_synced   TEXT
);

CREATE TABLE IF NOT EXISTS mf_transactions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  folio_no      TEXT,
  fund_name     TEXT    NOT NULL,
  txn_date      TEXT    NOT NULL,
  txn_type      TEXT    CHECK(txn_type IN ('Purchase','Redemption','Dividend','SIP')),
  units         REAL,
  nav           REAL,
  amount        REAL,
  balance_units REAL
);

CREATE TABLE IF NOT EXISTS stock_holdings (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  symbol            TEXT    NOT NULL UNIQUE,
  exchange          TEXT    NOT NULL DEFAULT 'NSE',
  company_name      TEXT,
  quantity          REAL    NOT NULL CHECK(quantity > 0),
  avg_buy_price     REAL    NOT NULL CHECK(avg_buy_price > 0),
  current_price     REAL    CHECK(current_price >= 0),
  last_price_fetched TEXT,
  invested_amt      REAL,
  current_value     REAL,
  pnl               REAL,
  pnl_pct           REAL
);

CREATE TABLE IF NOT EXISTS stock_transactions (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  symbol        TEXT    NOT NULL,
  txn_date      TEXT    NOT NULL,
  txn_type      TEXT    NOT NULL CHECK(txn_type IN ('BUY','SELL')),
  quantity      REAL    NOT NULL CHECK(quantity > 0),
  price         REAL    NOT NULL CHECK(price > 0),
  amount        REAL    NOT NULL,
  notes         TEXT
);

-- RSU vest lots (US-listed, priced in USD). One row per vest so each lot keeps
-- its own cost basis: vest price × USD/INR on the vest date. Current value uses
-- the live price × live USD/INR, refreshed from Yahoo via the Python service.
CREATE TABLE IF NOT EXISTS rsu_holdings (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  symbol            TEXT    NOT NULL,
  quantity          REAL    NOT NULL CHECK(quantity > 0),
  vest_price        REAL    NOT NULL CHECK(vest_price > 0),   -- USD per share
  vest_date         TEXT    NOT NULL,
  vest_fx           REAL    NOT NULL CHECK(vest_fx > 0),      -- USD/INR on vest date
  current_price     REAL,                                     -- USD
  prev_close        REAL,                                     -- USD
  fx_rate           REAL,                                     -- live USD/INR
  last_price_fetched TEXT,
  notes             TEXT,
  created_at        TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_reports (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  month_key     TEXT    NOT NULL,
  report_type   TEXT    NOT NULL,
  content       TEXT    NOT NULL,
  generated_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ai_chat_history (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id    TEXT    NOT NULL,
  role          TEXT    NOT NULL CHECK(role IN ('user','assistant')),
  content       TEXT    NOT NULL,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS splits (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  description TEXT    NOT NULL,
  total_amount REAL   NOT NULL CHECK(total_amount > 0),
  date        TEXT    NOT NULL,
  paid_by     TEXT    NOT NULL DEFAULT 'me',
  settled     INTEGER NOT NULL DEFAULT 0 CHECK(settled IN (0,1)),
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS split_participants (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  split_id     INTEGER NOT NULL REFERENCES splits(id) ON DELETE CASCADE,
  name         TEXT    NOT NULL,
  share        REAL    NOT NULL CHECK(share > 0),
  amount_paid  REAL    NOT NULL DEFAULT 0,
  settled      INTEGER NOT NULL DEFAULT 0 CHECK(settled IN (0,1)),
  settled_date TEXT
);

CREATE INDEX IF NOT EXISTS idx_splits_date     ON splits(date);
CREATE INDEX IF NOT EXISTS idx_split_parts     ON split_participants(split_id);

CREATE TABLE IF NOT EXISTS self_transfers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  date          TEXT    NOT NULL,
  amount        REAL    NOT NULL CHECK(amount > 0),
  description   TEXT    NOT NULL DEFAULT 'HDFC to SBI Transfer',
  month_key     TEXT    NOT NULL,
  from_account  TEXT    NOT NULL DEFAULT 'HDFC',
  to_account    TEXT    NOT NULL DEFAULT 'SBI',
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS account_balances (
  account       TEXT    PRIMARY KEY,
  initial_bal   REAL    NOT NULL DEFAULT 0,
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS custom_categories (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  type       TEXT    NOT NULL CHECK(type IN ('expense','income')),
  label      TEXT    NOT NULL,
  emoji      TEXT    NOT NULL DEFAULT '📦',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE(type, label)
);

CREATE TABLE IF NOT EXISTS custom_payment_modes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  label      TEXT    NOT NULL UNIQUE,
  emoji      TEXT    NOT NULL DEFAULT '💳',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Assets outside MF/stocks: NPS, FDs, EPF/PF/PPF, ESOPs/RSUs, gold/silver, etc.
-- `name` is encrypted at rest. `meta` is free-form JSON per kind
-- (e.g. FD rate + maturity, ESOP vesting, grams of gold).
CREATE TABLE IF NOT EXISTS other_assets (
  id                   INTEGER PRIMARY KEY AUTOINCREMENT,
  kind                 TEXT    NOT NULL CHECK(kind IN ('nps','fd','epf','ppf','esop','rsu','gold','silver','commodity','real_estate','cash','other')),
  name                 TEXT    NOT NULL,
  invested             REAL    CHECK(invested >= 0),
  current_value        REAL    NOT NULL CHECK(current_value >= 0),
  monthly_contribution REAL    CHECK(monthly_contribution >= 0),
  expected_return      REAL,
  maturity_date        TEXT,
  meta                 TEXT,
  updated_at           TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- One row per day: net worth total + per-class breakdown, for the history chart.
CREATE TABLE IF NOT EXISTS networth_snapshots (
  date       TEXT PRIMARY KEY,
  total      REAL NOT NULL,
  breakdown  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_exp_month     ON expenses(month_key);
CREATE INDEX IF NOT EXISTS idx_exp_cat       ON expenses(category);
CREATE INDEX IF NOT EXISTS idx_exp_date      ON expenses(date);
CREATE INDEX IF NOT EXISTS idx_inc_month     ON income(month_key);
CREATE INDEX IF NOT EXISTS idx_loans_person  ON loans(person);
CREATE INDEX IF NOT EXISTS idx_loans_settled ON loans(settled);
CREATE INDEX IF NOT EXISTS idx_chat_session  ON ai_chat_history(session_id);
CREATE INDEX IF NOT EXISTS idx_st_month      ON self_transfers(month_key);
CREATE INDEX IF NOT EXISTS idx_st_date       ON self_transfers(date);
