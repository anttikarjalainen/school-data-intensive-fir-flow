/**
 * Reads the audit trail of one flight from the FIR DB's append-only
 * flight_events table (project work part 1, chapter 4.1).
 */
import "server-only";
import { firDb } from "../db/connections";
import type { FlightEvent } from "../../shared/types";

export async function listFlightEvents(flightId: string): Promise<FlightEvent[]> {
  const { rows } = await firDb().query<{
    event_id: string; event_type: string; description: string; event_time: Date; display_name: string | null;
  }>(
    `SELECT e.event_id, e.event_type, e.description, e.event_time, u.display_name
       FROM flight_events e LEFT JOIN users u ON u.user_id = e.user_id
      WHERE e.flight_id = $1
      ORDER BY e.event_time DESC
      LIMIT 20`,
    [flightId],
  );
  return rows.map((r) => ({
    eventId: r.event_id,
    eventType: r.event_type,
    description: r.description,
    eventTime: r.event_time.toISOString(),
    userName: r.display_name,
  }));
}
