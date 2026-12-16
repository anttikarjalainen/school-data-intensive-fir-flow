/**
 * Outbox relay: delivers controller decisions from the Inbound DB to the FIR DB.
 * Transactional outbox pattern – project work part 1, chapter 4.3.
 *
 * THE PROBLEM
 *   Granting clearance changes two databases: the inbound aircraft becomes
 *   CLEARED in the Inbound DB, and it must appear as domestic traffic in the
 *   FIR DB. A distributed (two-phase) transaction would lock both databases
 *   and could block the system if the coordinator failed.
 *
 * THE SOLUTION
 *   1. The API saves the status change AND a message in the `outbox` table in
 *      one local transaction (lib/server/services/decisions.ts). Either both
 *      are saved or neither is.
 *   2. This relay looks for undelivered messages (published_at IS NULL)
 *      about twice a second.
 *   3. It applies each message to the FIR DB in a local FIR DB transaction:
 *        CLEARANCE_GRANTED    → add the aircraft to `flights` + audit event
 *        AIRCRAFT_HELD        → audit event only
 *        CLEARANCE_OVERRIDDEN → remove the aircraft from `flights` + audit event
 *   4. Then it marks the message delivered in the Inbound DB.
 *
 * WHY IT IS SAFE
 *   - No duplicates: if the relay crashes between steps 3 and 4, the message
 *     is delivered again. The FIR DB inserts use ON CONFLICT DO NOTHING – the
 *     aircraft is identified by flight_id and the event by event_id (= the
 *     outbox message id) – so a second delivery changes nothing (idempotent,
 *     "at-least-once" delivery).
 *   - Several relays at once: FOR UPDATE SKIP LOCKED gives each relay
 *     different messages, so no message is processed twice in parallel.
 *   - Order: messages are delivered in the order they were created.
 *   - No distributed deadlock: no transaction ever holds locks in both
 *     databases at the same time waiting for the other.
 */
import type { PoolClient } from "pg";
import { firDb, inboundDb } from "../lib/server/db/connections";
import { withTransaction } from "../lib/server/db/transaction";
import type { InboundFlight } from "../lib/shared/types";

const BATCH_SIZE = 50;

type OutboxMessage = {
  id: string;
  aggregate_id: string;
  event_type: "CLEARANCE_GRANTED" | "AIRCRAFT_HELD" | "CLEARANCE_OVERRIDDEN";
  payload: {
    flight: InboundFlight;
    decidedBy: { userId: string; displayName: string };
    decidedAt: string;
    description: string;
  };
};

/** Creates the cleared aircraft in the FIR DB. Same flight_id as in the Inbound DB. */
async function addClearedFlight(fir: PoolClient, flight: InboundFlight) {
  await fir.query(
    `INSERT INTO flights (flight_id, callsign, origin_airport, origin_name, destination_airport, destination_name,
       estimated_entry_time, latitude, longitude, heading, altitude, speed, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'CRUISING')
     ON CONFLICT (flight_id) DO NOTHING`,
    [
      flight.flightId, flight.callsign, flight.origin.icao, flight.origin.name, flight.destination.icao,
      flight.destination.name, flight.etaFirEntry, flight.latitude, flight.longitude, flight.heading,
      flight.altitudeFt, flight.speedKt,
    ],
  );
}

/**
 * An override sends the aircraft back to PENDING, so it is no longer part of
 * domestic traffic. Only aircraft that came in through a clearance are removed
 * (estimated_entry_time is set only for those).
 */
async function removeOverriddenFlight(fir: PoolClient, flightId: string) {
  await fir.query("DELETE FROM flights WHERE flight_id = $1 AND estimated_entry_time IS NOT NULL", [flightId]);
}

async function recordAuditEvent(fir: PoolClient, message: OutboxMessage) {
  await fir.query(
    `INSERT INTO flight_events (event_id, flight_id, callsign, user_id, event_type, description, event_time)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (event_id) DO NOTHING`,
    [
      message.id, message.aggregate_id, message.payload.flight.callsign, message.payload.decidedBy.userId,
      message.event_type, message.payload.description, message.payload.decidedAt,
    ],
  );
}

/** Step 3: applies one message to the FIR DB in its own local transaction. */
function deliverToFirDb(message: OutboxMessage) {
  return withTransaction(firDb(), async (fir) => {
    // Flight row before its event row: the same lock order everywhere (ch. 4.3).
    if (message.event_type === "CLEARANCE_GRANTED") await addClearedFlight(fir, message.payload.flight);
    if (message.event_type === "CLEARANCE_OVERRIDDEN") await removeOverriddenFlight(fir, message.aggregate_id);
    await recordAuditEvent(fir, message);
  });
}

/** Delivers the waiting messages. Returns how many were delivered. */
export async function publishPendingOutboxMessages(): Promise<number> {
  return withTransaction(
    inboundDb(),
    async (inbound) => {
      const { rows } = await inbound.query<OutboxMessage>(
        `SELECT id, aggregate_id, event_type, payload
           FROM outbox
          WHERE published_at IS NULL
          ORDER BY created_at
          LIMIT ${BATCH_SIZE}
          FOR UPDATE SKIP LOCKED`,
      );
      for (const message of rows) {
        await deliverToFirDb(message);
        await inbound.query("UPDATE outbox SET published_at = clock_timestamp() WHERE id = $1", [message.id]);
        console.log(`[relay] ${message.event_type} ${message.payload.flight.callsign} delivered to FIR DB`);
      }
      return rows.length;
    },
    // The relay is not interactive, so it can wait longer for locks than the API.
    { lockTimeout: "10s" },
  );
}
