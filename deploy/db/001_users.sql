-- users
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  fullname TEXT NOT NULL,
  email TEXT,
  department TEXT,
  role TEXT NOT NULL,              -- IT_ADMIN | OPERATOR_MODUWASH_CR | USER
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

-- sessions (opsional; untuk audit sesi)
CREATE TABLE IF NOT EXISTS sessions(
  id BIGSERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id),
  jwt_id TEXT NOT NULL,
  ip TEXT, ua TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

-- audit log (ALCOA)
CREATE TABLE IF NOT EXISTS audit_logs(
  id BIGSERIAL PRIMARY KEY,
  user_id INT REFERENCES users(id),
  action TEXT NOT NULL,            
  path TEXT,
  at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  meta_json JSONB
);
