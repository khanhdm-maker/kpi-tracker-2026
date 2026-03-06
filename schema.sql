-- KPI Tracker 2026 — D1 Schema
-- Chạy lệnh: wrangler d1 execute kpi-db --file=schema.sql --remote

CREATE TABLE IF NOT EXISTS users (
  id           TEXT PRIMARY KEY,
  email        TEXT UNIQUE NOT NULL,
  name         TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role         TEXT NOT NULL DEFAULT 'member',
  created_at   INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS teams (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  manager_id TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  FOREIGN KEY (manager_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS team_members (
  team_id              TEXT NOT NULL,
  user_id              TEXT NOT NULL,
  kpi_revenue_override TEXT,
  kpi_profit_override  TEXT,
  added_at             INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (team_id, user_id),
  FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS kpi_monthly (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  year       INTEGER NOT NULL,
  month      INTEGER NOT NULL,
  revenue    REAL,
  cost       REAL,
  profit     REAL,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(user_id, year, month),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS kpi_daily (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  year       INTEGER NOT NULL,
  month      INTEGER NOT NULL,
  day        INTEGER NOT NULL,
  revenue    REAL,
  cost       REAL,
  updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
  UNIQUE(user_id, year, month, day),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Admin mặc định: admin@kpi.com / Admin@2026
-- (password_hash sẽ tự update lần đầu đăng nhập)
INSERT OR IGNORE INTO users (id, email, name, password_hash, role)
VALUES ('usr_admin_001', 'admin@kpi.com', 'Admin', 'SEED', 'admin');
