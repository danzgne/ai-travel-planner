-- The whole of Part C. Every statement is idempotent: it runs on every start.
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY,
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  display_name text NOT NULL,
  interests text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS groups (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  owner_id uuid NOT NULL REFERENCES users (id),
  total_vnd integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS group_members (
  group_id uuid NOT NULL REFERENCES groups (id),
  user_id uuid NOT NULL REFERENCES users (id),
  cap_vnd integer,
  joined_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE TABLE IF NOT EXISTS invites (
  token_hash text PRIMARY KEY,
  group_id uuid NOT NULL REFERENCES groups (id),
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS trips (
  id uuid PRIMARY KEY,
  author_id uuid NOT NULL REFERENCES users (id),
  group_id uuid REFERENCES groups (id),
  as_of date NOT NULL,
  dates jsonb NOT NULL,
  hours jsonb NOT NULL,
  starting_point text NOT NULL,
  amount_vnd integer,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS runs (
  id uuid PRIMARY KEY,
  trip_id uuid NOT NULL REFERENCES trips (id),
  log jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS proposals (
  id uuid PRIMARY KEY,
  trip_id uuid NOT NULL REFERENCES trips (id),
  places jsonb NOT NULL,
  warning jsonb,
  run_id uuid NOT NULL REFERENCES runs (id),
  status text NOT NULL CHECK (status IN ('open', 'confirming', 'confirmed')),
  plan_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- When a confirmation claimed the proposal; a stale claim can be taken over (CLAIM_TTL_MS).
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS claimed_at timestamptz;

CREATE TABLE IF NOT EXISTS plans (
  id uuid PRIMARY KEY,
  trip_id uuid NOT NULL REFERENCES trips (id),
  author_id uuid NOT NULL REFERENCES users (id),
  revision integer NOT NULL,
  stops jsonb NOT NULL,
  warning jsonb,
  run_id uuid REFERENCES runs (id),
  saved_revision integer,
  saved_at timestamptz,
  saving_since timestamptz
);

CREATE TABLE IF NOT EXISTS plan_saves (
  plan_id uuid NOT NULL REFERENCES plans (id),
  revision integer NOT NULL,
  response jsonb NOT NULL,
  PRIMARY KEY (plan_id, revision)
);
