/**
 * Controller decisions on inbound aircraft: grant clearance, hold, override.
 * Project work part 1, chapter 4.3 ("Concurrency and deadlocks").
 *
 * How a decision is saved:
 *
 *   1. Optimistic concurrency control. The UPDATE only matches if the row
 *      still has the version the controller saw AND a status the decision is
 *      allowed from. If someone else changed the aircraft first, nothing is
 *      overwritten: the controller is told who changed it and when.
 *
 *   2. The status change and an outbox message are written in ONE local
 *      transaction in the Inbound DB. The outbox relay (worker/outbox-relay.ts)
 *      later delivers the message to the FIR DB – no distributed transaction.
 *
 *   3. The database trigger enforces the state machine of table 4, so even a
 *      bug here cannot save an invalid status change.
 */
import "server-only";
import type { PoolClient } from "pg";
import { inboundDb } from "../db/connections";
import { withTransaction } from "../db/transaction";
import { HttpError } from "../api";
import { formatUtcTime } from "../../shared/aviation";
import type { Decision, DecisionConflict, InboundFlight, InboundStatus, SessionUser } from "../../shared/types";
import { toInbound } from "./traffic";

/** Table 4: which status each decision moves from and to. */
const TRANSITIONS: Record<Decision, { from: InboundStatus[]; to: InboundStatus; event: string; verb: string }> = {
  clear: { from: ["PENDING", "HELD"], to: "CLEARED", event: "CLEARANCE_GRANTED", verb: "granted clearance" },
  hold: { from: ["PENDING"], to: "HELD", event: "AIRCRAFT_HELD", verb: "put on hold" },
  override: { from: ["HELD", "CLEARED"], to: "PENDING", event: "CLEARANCE_OVERRIDDEN", verb: "set back to pending" },
};

export type DecisionResult =
  | { ok: true; flight: InboundFlight }
  | { ok: false; conflict: DecisionConflict; message: string };

/** Human-readable explanation shown to the controller who lost the race. */
function conflictMessage(c: DecisionConflict): string {
  const what: Record<InboundStatus, string> = {
    HELD: "was put on hold",
    CLEARED: "was granted clearance",
    PENDING: "was set back to pending",
  };
  if (!c.changedBy || !c.changedAt) return `${c.callsign} has changed since you loaded it. The view has been refreshed.`;
  return `${c.callsign} ${what[c.currentStatus]} by ${c.changedBy} at ${formatUtcTime(c.changedAt, true)}.`;
}

async function applyDecision(
  client: PoolClient,
  decision: Decision,
  flightId: string,
  versionSeen: number,
  user: SessionUser,
): Promise<DecisionResult> {
  const transition = TRANSITIONS[decision];

  const updated = await client.query(
    `UPDATE inbound_flights
        SET status = $1, version = version + 1,
            last_changed_by = $2, last_changed_by_name = $3, last_changed_at = clock_timestamp()
      WHERE flight_id = $4
        AND version = $5            -- unchanged since the controller loaded it
        AND status = ANY($6)        -- the decision is allowed from the current status
      RETURNING *`,
    [transition.to, user.userId, user.displayName, flightId, versionSeen, transition.from],
  );

  if (updated.rowCount === 0) {
    const current = await client.query("SELECT * FROM inbound_flights WHERE flight_id = $1", [flightId]);
    if (current.rowCount === 0) throw new HttpError(404, `Flight ${flightId} not found`);
    const row = toInbound(current.rows[0]);
    const conflict: DecisionConflict = {
      callsign: row.callsign,
      currentStatus: row.status,
      changedBy: row.lastChangedBy,
      changedAt: row.lastChangedAt,
      version: row.version,
    };
    return { ok: false, conflict, message: conflictMessage(conflict) };
  }

  const flight = toInbound(updated.rows[0]);
  await client.query(
    `INSERT INTO outbox (aggregate_id, event_type, payload) VALUES ($1, $2, $3)`,
    [
      flightId,
      transition.event,
      {
        flight, // everything the FIR DB needs to create the aircraft on clearance
        decidedBy: { userId: user.userId, displayName: user.displayName },
        decidedAt: flight.lastChangedAt,
        description: `${flight.callsign} ${transition.verb} by ${user.displayName}`,
      },
    ],
  );
  return { ok: true, flight };
}

export function decide(decision: Decision, flightId: string, versionSeen: number, user: SessionUser) {
  return withTransaction(inboundDb(), (client) => applyDecision(client, decision, flightId, versionSeen, user));
}

/**
 * Clears several aircraft at once. Rows are locked in flight_id order with
 * SELECT … ORDER BY flight_id FOR UPDATE, so two batches touching the same
 * aircraft always lock them in the same order and cannot deadlock (ch. 4.3).
 */
export function clearBatch(items: { flightId: string; version: number }[], user: SessionUser) {
  const sorted = [...items].sort((a, b) => a.flightId.localeCompare(b.flightId));
  return withTransaction(inboundDb(), async (client) => {
    await client.query("SELECT flight_id FROM inbound_flights WHERE flight_id = ANY($1) ORDER BY flight_id FOR UPDATE", [
      sorted.map((i) => i.flightId),
    ]);
    const results: DecisionResult[] = [];
    for (const item of sorted) results.push(await applyDecision(client, "clear", item.flightId, item.version, user));
    return results;
  });
}
