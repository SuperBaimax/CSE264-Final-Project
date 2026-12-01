-- Complete schema for a fresh installation. Run with node db/setup.js.
-- The transaction keeps the schema from being partially initialized.
BEGIN;

CREATE TABLE users (
    id            SERIAL PRIMARY KEY,
    name          TEXT NOT NULL CHECK (btrim(name) <> ''),
    email         TEXT NOT NULL CHECK (email = lower(btrim(email)) AND email <> ''),
    password_hash TEXT NOT NULL CHECK (btrim(password_hash) <> ''),
    role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (email)
);

-- Session cookies contain random tokens. Store only their hashes and expiry.
CREATE TABLE sessions (
    token_hash BYTEA PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    user_id    INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL CHECK (expires_at > created_at)
);

-- Plans describe the catalog. Each subscription below is one account’s term.
CREATE TABLE plans (
    id            SERIAL PRIMARY KEY,
    slug          TEXT NOT NULL UNIQUE CHECK (btrim(slug) <> ''),
    name          TEXT NOT NULL CHECK (btrim(name) <> ''),
    quota_bytes   BIGINT NOT NULL CHECK (quota_bytes > 0),
    duration_days INTEGER NOT NULL CHECK (duration_days > 0),
    device_limit  INTEGER NOT NULL CHECK (device_limit > 0),
    is_published  BOOLEAN NOT NULL DEFAULT false
);

CREATE TABLE subscriptions (
    id          SERIAL PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users (id),
    plan_id     INTEGER NOT NULL REFERENCES plans (id),
    -- Save the allowance at assignment so that edits to the catalog do not
    -- change the allowance for a subscription that has already started.
    quota_bytes BIGINT NOT NULL CHECK (quota_bytes > 0),
    starts_at   TIMESTAMPTZ NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL CHECK (expires_at > starts_at),
    is_current  BOOLEAN NOT NULL DEFAULT true
);

-- Replacing a subscription clears the old flag and inserts a new row in one
-- transaction. A current row can be expired so users can still see its expiry.
CREATE UNIQUE INDEX subscriptions_one_current_per_user
    ON subscriptions (user_id) WHERE is_current;

-- A null plan_id makes a node shared. A specific plan requires an active
-- subscription; administrators can see all nodes and their optional host IPs.
CREATE TABLE servers (
    id     SERIAL PRIMARY KEY,
    name   TEXT NOT NULL CHECK (btrim(name) <> ''),
    region TEXT NOT NULL CHECK (btrim(region) <> ''),
    status TEXT NOT NULL DEFAULT 'offline'
           CHECK (status IN ('online', 'maintenance', 'offline')),
    plan_id INTEGER REFERENCES plans (id),
    ip_address INET CONSTRAINT servers_ip_address_host
               CHECK (masklen(ip_address) = CASE family(ip_address) WHEN 4 THEN 32 ELSE 128 END),
    UNIQUE (region, name)
);

CREATE TABLE announcements (
    id           SERIAL PRIMARY KEY,
    title        TEXT NOT NULL CHECK (btrim(title) <> ''),
    body         TEXT NOT NULL CHECK (btrim(body) <> ''),
    published_at TIMESTAMPTZ
);

-- Each row is a UTC daily total for one subscription. The quota and chart queries
-- read these totals. A future collector must convert raw counters to deltas
-- before updating them.
CREATE TABLE usage_records (
    subscription_id INTEGER NOT NULL REFERENCES subscriptions (id),
    usage_date      DATE NOT NULL,
    upload_bytes    BIGINT NOT NULL DEFAULT 0 CHECK (upload_bytes >= 0),
    download_bytes  BIGINT NOT NULL DEFAULT 0 CHECK (download_bytes >= 0),
    PRIMARY KEY (subscription_id, usage_date)
);

COMMIT;
