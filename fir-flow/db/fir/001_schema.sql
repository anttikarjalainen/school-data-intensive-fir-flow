-- =============================================================================
-- FIR DB – aircraft that are currently inside the Finland FIR (EFIN).
-- Project work part 1: chapters 3.1 (databases), 3.2 (data model) and 4 (control).
--
-- Database accounts (created by scripts/migrate.ts before this file runs):
--   firflow_api     – the Next.js API
--   firflow_worker  – the outbox relay and the traffic simulator
-- Each account only gets the privileges it needs (chapter 4.2).
-- =============================================================================

-- Users of the system. Passwords are never stored here (identity comes from
-- the identity provider; in this project a mock sign-in). Chapter 4.2.
CREATE TABLE users (
  user_id      TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  -- Part 1 defines a single role: Air Traffic Controller.
  role         TEXT NOT NULL CHECK (role IN ('ATC')),
  email        TEXT NOT NULL UNIQUE,
  last_login   TIMESTAMPTZ
);

-- "Every login is recorded with the user and time" (chapter 4.2).
CREATE TABLE login_audit (
  login_id  BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id   TEXT NOT NULL REFERENCES users (user_id),
  logged_in TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per aircraft flying inside the Finland FIR (entity Flight, table 3).
CREATE TABLE flights (
  flight_id            TEXT PRIMARY KEY,           -- same id as in the Inbound DB
  callsign             TEXT NOT NULL CHECK (callsign ~ '^[A-Z0-9]{2,8}$'),
  origin_airport       CHAR(4) CHECK (origin_airport ~ '^[A-Z]{4}$'),
  origin_name          TEXT,
  destination_airport  CHAR(4) CHECK (destination_airport ~ '^[A-Z]{4}$'),
  destination_name     TEXT,
  entry_time           TIMESTAMPTZ,                -- when the aircraft entered the FIR (NULL = departed inside)
  estimated_entry_time TIMESTAMPTZ,                -- ETA that was planned while it was inbound
  latitude             DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude            DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  heading              DOUBLE PRECISION NOT NULL CHECK (heading >= 0 AND heading < 360),
  altitude             INTEGER NOT NULL CHECK (altitude >= 0),   -- feet
  speed                INTEGER NOT NULL CHECK (speed >= 0),      -- ground speed, knots
  status               TEXT NOT NULL CHECK (status IN ('CLIMBING', 'CRUISING', 'DESCENDING')),
  -- Optimistic concurrency control (chapter 4.3). Bumped by controller
  -- decisions, not by position updates from the simulator.
  version              INTEGER NOT NULL DEFAULT 1,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Append-only audit trail of everything that happens to a flight (entity
-- Flight_Event, chapter 4.1).
--
-- Deviation from the ER model: flight_id has no foreign key to flights. A HOLD
-- decision is recorded for an aircraft that is still in the Inbound DB, so the
-- referenced flight may not exist in this fragment (yet, or any more).
CREATE TABLE flight_events (
  event_id    UUID PRIMARY KEY,                    -- = outbox message id, makes the relay idempotent
  flight_id   TEXT NOT NULL,
  callsign    TEXT NOT NULL,
  user_id     TEXT REFERENCES users (user_id),     -- NULL for system events
  event_type  TEXT NOT NULL CHECK (event_type IN ('CLEARANCE_GRANTED', 'AIRCRAFT_HELD', 'CLEARANCE_OVERRIDDEN', 'ENTERED_FIR', 'LEFT_FIR', 'LANDED')),
  description TEXT NOT NULL,
  event_time  TIMESTAMPTZ NOT NULL
);
CREATE INDEX flight_events_by_flight ON flight_events (flight_id, event_time DESC);

-- The audit trail must never change once written, even if an account with
-- broader privileges tries (chapter 4.1). TRUNCATE is still possible for the
-- database owner, which is what `npm run db:reset` uses.
CREATE FUNCTION reject_flight_event_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'flight_events is append-only: % is not allowed', TG_OP;
END;
$$;

CREATE TRIGGER flight_events_append_only
  BEFORE UPDATE OR DELETE ON flight_events
  FOR EACH ROW EXECUTE FUNCTION reject_flight_event_change();

-- ---------------------------------------------------------------------------
-- Privileges (least privilege, chapter 4.2)
-- ---------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;

-- API: reads everything it shows, records logins, may only INSERT events.
GRANT SELECT ON users, flights, flight_events TO firflow_api;
GRANT UPDATE (last_login) ON users TO firflow_api;
GRANT INSERT ON login_audit, flight_events TO firflow_api;

-- Worker: the relay creates flights and events, the simulator moves aircraft
-- and removes those that have left the FIR or landed.
GRANT SELECT, INSERT, UPDATE, DELETE ON flights TO firflow_worker;
GRANT SELECT, INSERT ON flight_events TO firflow_worker;
GRANT SELECT ON users TO firflow_worker;
