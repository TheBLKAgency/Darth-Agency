CREATE TABLE IF NOT EXISTS trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  action TEXT NOT NULL CHECK(action IN ('BUY', 'SELL')),
  token_mint TEXT NOT NULL,
  token_symbol TEXT,
  amount_tokens REAL,
  amount_sol REAL,
  price_usd REAL,
  tx_signature TEXT,
  strategy TEXT,
  reason TEXT,
  pnl_usd REAL,
  pnl_pct REAL,
  dry_run INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS portfolio_snapshots (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  total_value_usd REAL NOT NULL,
  sol_balance REAL NOT NULL,
  positions_json TEXT
);

CREATE TABLE IF NOT EXISTS token_watchlist (
  mint TEXT PRIMARY KEY,
  symbol TEXT,
  safety_score INTEGER,
  last_checked TEXT,
  notes TEXT
);

CREATE INDEX IF NOT EXISTS idx_trades_timestamp ON trades(timestamp);
CREATE INDEX IF NOT EXISTS idx_trades_token ON trades(token_mint);
CREATE INDEX IF NOT EXISTS idx_trades_strategy ON trades(strategy);
CREATE INDEX IF NOT EXISTS idx_snapshots_timestamp ON portfolio_snapshots(timestamp);
