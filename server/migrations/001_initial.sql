CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE account_role AS ENUM ('resident', 'supervisor', 'technician');
CREATE TYPE ticket_status AS ENUM ('new', 'assigned', 'in_progress', 'closed');

CREATE TABLE accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  apartment TEXT,
  role account_role NOT NULL,
  password_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  session_version INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_number BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'urgent')),
  status ticket_status NOT NULL DEFAULT 'new',
  resident_id UUID NOT NULL REFERENCES accounts(id),
  assigned_to UUID REFERENCES accounts(id),
  photo_filename TEXT,
  repair_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  CHECK ((status = 'closed') = (closed_at IS NOT NULL))
);

CREATE INDEX tickets_resident_created_idx ON tickets (resident_id, created_at DESC);
CREATE INDEX tickets_technician_created_idx ON tickets (assigned_to, created_at DESC);
CREATE INDEX tickets_status_created_idx ON tickets (status, created_at DESC);

CREATE TABLE ticket_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id UUID NOT NULL REFERENCES tickets(id),
  actor_id UUID NOT NULL REFERENCES accounts(id),
  event_type TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ticket_events_ticket_created_idx ON ticket_events (ticket_id, created_at ASC);
