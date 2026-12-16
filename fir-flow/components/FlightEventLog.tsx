"use client";
/** Audit trail of one aircraft, read from the FIR DB's append-only flight_events table. */
import { useEffect, useState } from "react";
import type { FlightEvent } from "@/lib/shared/types";
import { utcTime } from "@/lib/shared/format";

export function FlightEventLog({ flightId, version }: { flightId: string; version: number }) {
  const [events, setEvents] = useState<FlightEvent[] | null>(null);

  // Reload when another aircraft is selected, when a decision changes the
  // version, and every few seconds (the relay delivers events asynchronously).
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch(`/api/flights/${flightId}/events`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : []))
        .then((data: FlightEvent[]) => !cancelled && setEvents(data))
        .catch(() => {});
    const first = setTimeout(load, 0);
    const timer = setInterval(load, 4000);
    return () => {
      cancelled = true;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [flightId, version]);

  return (
    <div className="flex flex-col gap-2 border-t border-line pt-3">
      <h3 className="text-xs tracking-[0.1em] text-muted">AUDIT LOG</h3>
      {events === null ? (
        <p className="text-[13px] text-muted">Loading…</p>
      ) : events.length === 0 ? (
        <p className="text-[13px] text-muted">No events recorded yet.</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-[13px]">
          {events.map((e) => (
            <li key={e.eventId} className="flex gap-3">
              <span className="font-mono text-dim">{utcTime(e.eventTime, true)}</span>
              <span>{e.description}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
