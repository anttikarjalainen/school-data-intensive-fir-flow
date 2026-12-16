-- =============================================================================
-- Inbound DB – aircraft approaching Finnish airspace that have not entered the
-- Finland FIR yet. Project work part 1: chapters 3.1, 3.3 and 4.3.
--
-- Database accounts (created by scripts/migrate.ts before this file runs):
--   firflow_api     – the Next.js API (controller decisions)
--   firflow_worker  – the outbox relay and the traffic simulator
-- =============================================================================

-- One row per inbound aircraft (entity InboundFlight, table 3).
CREATE TABLE inbound_flights (
  flight_id            TEXT PRIMARY KEY,
  callsign             TEXT NOT NULL CHECK (callsign ~ '^[A-Z0-9]{2,8}$'),
  origin_airport       CHAR(4) CHECK (origin_airport ~ '^[A-Z]{4}$'),
  origin_name          TEXT,
  destination_airport  CHAR(4) CHECK (destination_airport ~ '^[A-Z]{4}$'),
  destination_name     TEXT,
  current_country      TEXT NOT NULL,              -- "Now over" in the UI
  entry_point          TEXT NOT NULL,              -- FIR boundary point, e.g. LAKUT
  entry_sector         TEXT NOT NULL CHECK (entry_sector IN ('South', 'West', 'North', 'East')),
  eta_fir_entry        TIMESTAMPTZ NOT NULL,
  latitude             DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude            DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  heading              DOUBLE PRECISION NOT NULL CHECK (heading >= 0 AND heading < 360),
  altitude             INTEGER NOT NULL CHECK (altitude >= 0),   -- feet
  speed                INTEGER NOT NULL CHECK (speed >= 0),      -- knots
  status               TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'HELD', 'CLEARED')),
  -- Optimistic concurrency control (chapter 4.3): a decision is only saved if
  -- the row still has the version the controller saw.
  version              INTEGER NOT NULL DEFAULT 1,
  -- Who made the latest decision, so a controller who loses a race can be told
  -- "BTI7MP was put on hold by J. Virtanen at 18:06:10 UTC".
  last_changed_by      TEXT,
  last_changed_by_name TEXT,
  last_changed_at      TIMESTAMPTZ
);
CREATE INDEX inbound_flights_by_status_eta ON inbound_flights (status, eta_fir_entry);

-- ---------------------------------------------------------------------------
-- Status state machine (table 4). Enforced in the database so that an invalid
-- change is rejected even if the application has a bug (chapter 4.1).
--
--   PENDING → CLEARED, PENDING → HELD, HELD → CLEARED,
--   HELD / CLEARED → PENDING (override)
-- ---------------------------------------------------------------------------
CREATE FUNCTION enforce_inbound_status_transition() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = OLD.status THEN
    RETURN NEW; -- position / ETA updates do not change the status
  END IF;
  IF (OLD.status, NEW.status) IN (
       ('PENDING', 'CLEARED'),
       ('PENDING', 'HELD'),
       ('HELD',    'CLEARED'),
       ('HELD',    'PENDING'),
       ('CLEARED', 'PENDING')) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Invalid status change % -> % for flight %', OLD.status, NEW.status, OLD.flight_id
    USING ERRCODE = 'check_violation';
END;
$$;

CREATE TRIGGER inbound_status_state_machine
  BEFORE UPDATE OF status ON inbound_flights
  FOR EACH ROW EXECUTE FUNCTION enforce_inbound_status_transition();

-- ---------------------------------------------------------------------------
-- Transactional outbox (chapter 4.3). A decision and its outbox message are
-- written in the same local transaction; the relay (worker/outbox-relay.ts)
-- later delivers the message to the FIR DB. No distributed transaction needed.
-- ---------------------------------------------------------------------------
CREATE TABLE outbox (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  aggregate_id TEXT NOT NULL,                      -- flight_id
  event_type   TEXT NOT NULL CHECK (event_type IN ('CLEARANCE_GRANTED', 'AIRCRAFT_HELD', 'CLEARANCE_OVERRIDDEN')),
  payload      JSONB NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  published_at TIMESTAMPTZ                         -- NULL = not delivered yet
);
-- Lets the relay find undelivered messages without scanning delivered ones.
CREATE INDEX outbox_unpublished ON outbox (created_at) WHERE published_at IS NULL;

-- ---------------------------------------------------------------------------
-- Privileges (least privilege, chapter 4.2)
-- ---------------------------------------------------------------------------
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;

-- API: may change only the decision columns, and can only add outbox messages.
GRANT SELECT ON inbound_flights TO firflow_api;
GRANT UPDATE (status, version, last_changed_by, last_changed_by_name, last_changed_at) ON inbound_flights TO firflow_api;
GRANT INSERT ON outbox TO firflow_api;

-- Worker: the simulator moves aircraft (position columns only), the relay
-- reads messages and marks them delivered.
GRANT SELECT ON inbound_flights TO firflow_worker;
GRANT UPDATE (latitude, longitude, heading, eta_fir_entry, current_country) ON inbound_flights TO firflow_worker;
GRANT SELECT ON outbox TO firflow_worker;
GRANT UPDATE (published_at) ON outbox TO firflow_worker;
