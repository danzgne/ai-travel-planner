-- Every statement is idempotent: it runs on every start.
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

-- PA#5: roles, group editing, logs and the rest of the scope.
ALTER TABLE users ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'member'
  CHECK (role IN ('member', 'business', 'admin', 'observer'));

ALTER TABLE plans ADD COLUMN IF NOT EXISTS co_editing boolean NOT NULL DEFAULT false;
ALTER TABLE plans ADD COLUMN IF NOT EXISTS edited_by uuid REFERENCES users (id);

CREATE TABLE IF NOT EXISTS log_lines (
  seq bigserial PRIMARY KEY,
  time timestamptz NOT NULL,
  level text NOT NULL,
  event text NOT NULL,
  ids text[] NOT NULL,
  line jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS log_lines_ids ON log_lines USING gin (ids);
CREATE INDEX IF NOT EXISTS log_lines_event_time ON log_lines (event, time);
CREATE INDEX IF NOT EXISTS log_lines_time ON log_lines (time);

CREATE TABLE IF NOT EXISTS stop_reports (
  id uuid PRIMARY KEY,
  plan_id uuid NOT NULL REFERENCES plans (id),
  run_id uuid REFERENCES runs (id),
  reporter_id uuid NOT NULL REFERENCES users (id),
  place_id text NOT NULL,
  date date NOT NULL,
  kind text NOT NULL,
  note text NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS want_to_go (
  user_id uuid NOT NULL REFERENCES users (id),
  place_id text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, place_id)
);

CREATE TABLE IF NOT EXISTS check_ins (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users (id),
  place_id text NOT NULL,
  created_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS check_ins_user ON check_ins (user_id);

CREATE TABLE IF NOT EXISTS reviews (
  user_id uuid NOT NULL REFERENCES users (id),
  place_id text NOT NULL,
  stars integer NOT NULL CHECK (stars BETWEEN 1 AND 5),
  text text NOT NULL,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (user_id, place_id)
);

CREATE TABLE IF NOT EXISTS posts (
  id uuid PRIMARY KEY,
  author_id uuid NOT NULL REFERENCES users (id),
  kind text NOT NULL CHECK (kind IN ('moment', 'promotional')),
  text text NOT NULL,
  place_id text,
  status text NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS post_likes (
  post_id uuid NOT NULL REFERENCES posts (id),
  user_id uuid NOT NULL REFERENCES users (id),
  PRIMARY KEY (post_id, user_id)
);

CREATE TABLE IF NOT EXISTS post_comments (
  id uuid PRIMARY KEY,
  post_id uuid NOT NULL REFERENCES posts (id),
  user_id uuid NOT NULL REFERENCES users (id),
  text text NOT NULL,
  created_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS companions (
  user_id uuid PRIMARY KEY REFERENCES users (id),
  about text NOT NULL
);

CREATE TABLE IF NOT EXISTS blocks (
  user_id uuid NOT NULL REFERENCES users (id),
  blocked_id uuid NOT NULL REFERENCES users (id),
  PRIMARY KEY (user_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS companion_reports (
  id uuid PRIMARY KEY,
  reporter_id uuid NOT NULL REFERENCES users (id),
  reported_id uuid NOT NULL REFERENCES users (id),
  reason text NOT NULL,
  created_at timestamptz NOT NULL
);
