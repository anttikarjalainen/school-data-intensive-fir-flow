"use client";
/**
 * Incoming Flights – aircraft that will enter Finnish airspace within the next
 * 30 minutes (project work part 1, ch. 2.2.3, FR3–FR4): table with status
 * filters, a details panel with the clearance workflow, and a batch clearance.
 */
import Link from "next/link";
import { useState } from "react";
import { DecisionPanel } from "./DecisionPanel";
import { FlightEventLog } from "./FlightEventLog";
import { StatusBadge } from "./StatusBadge";
import { useTraffic } from "./TrafficProvider";
import { useSelectedCallsign } from "./useSelectedFlight";
import { airportText, finnishLocalTime, flightLevelText, utcTime } from "@/lib/shared/format";
import type { InboundFlight, InboundStatus } from "@/lib/shared/types";

type Filter = "ALL" | InboundStatus;
const FILTERS: { id: Filter; label: string }[] = [
  { id: "ALL", label: "All" },
  { id: "PENDING", label: "Pending" },
  { id: "HELD", label: "Held" },
  { id: "CLEARED", label: "Cleared" },
];
const COLUMNS = "grid-cols-[100px_minmax(0,1fr)_120px_100px_100px_110px]";

/** Opens Flight Monitoring with this aircraft selected; the map moves to show it. */
function ShowOnMapLink({ callsign, className = "" }: { callsign: string; className?: string }) {
  return (
    <Link
      href={`/monitoring?sel=${encodeURIComponent(callsign)}`}
      className={`flex min-h-10 items-center gap-1.5 text-sm text-accent hover:underline ${className}`}
      aria-label={`Show ${callsign} on the map`}
    >
      <svg aria-hidden width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
        <path d="M8 15s5-4.6 5-8.5A5 5 0 0 0 3 6.5C3 10.4 8 15 8 15Z" />
        <circle cx="8" cy="6.5" r="1.8" />
      </svg>
      Map
    </Link>
  );
}

function Details({ flight }: { flight: InboundFlight }) {
  const field = (label: string, value: React.ReactNode, mono = false) => (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-[3px] ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  );
  return (
    <section aria-label="Flight details" className="flex min-w-0 flex-[1_1_420px] flex-col gap-[18px] rounded-lg border border-line bg-panel px-[22px] py-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-mono text-[26px] font-bold text-ink-strong">{flight.callsign}</h2>
        <div className="flex items-center gap-3">
          <ShowOnMapLink callsign={flight.callsign} className="rounded-md border border-line px-3" />
          <StatusBadge status={flight.status} />
        </div>
      </div>
      <p className="text-base leading-normal">
        {airportText(flight.origin)} <span className="text-muted">→</span> {airportText(flight.destination)}
      </p>
      <dl className="grid grid-cols-2 gap-x-[18px] gap-y-3.5 text-sm">
        {field("Now over", flight.currentCountry)}
        {field("Entry point", flight.entryPoint, true)}
        {field(
          "Estimated entry",
          <>
            {utcTime(flight.etaFirEntry)} UTC <span className="font-sans text-dim">({finnishLocalTime(flight.etaFirEntry)} local)</span>
          </>,
          true,
        )}
        {field("Flight level", flightLevelText(flight.altitudeFt), true)}
        {field("Entry sector", flight.entrySector)}
        {field("Ground speed", `${flight.speedKt} kt`, true)}
      </dl>
      <DecisionPanel key={flight.flightId} flight={flight} large />
      <FlightEventLog flightId={flight.flightId} version={flight.version} />
    </section>
  );
}

/** "Grant clearance to all held aircraft" – one transaction, rows locked in flight_id order. */
function ClearAllHeld({ held }: { held: InboundFlight[] }) {
  const { refresh } = useTraffic();
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (held.length === 0 && !result) return null;

  async function clearAll() {
    setBusy(true);
    const response = await fetch("/api/inbound/clear-batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ flights: held.map((f) => ({ flightId: f.flightId, version: f.version })) }),
    });
    const body = await response.json().catch(() => ({}));
    setResult(
      response.ok
        ? `${body.cleared} aircraft cleared.${body.conflicts.length ? " " + body.conflicts.join(" ") : ""}`
        : (body.error ?? "Batch clearance failed."),
    );
    setBusy(false);
    await refresh();
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line px-[18px] py-3 text-sm">
      {held.length > 0 && (
        <button type="button" onClick={clearAll} disabled={busy} className="min-h-10 rounded-md border border-accent px-3.5 text-accent">
          Grant clearance to all held ({held.length})
        </button>
      )}
      {result && <span role="status" className="text-dim">{result}</span>}
    </div>
  );
}

export function IncomingView() {
  const { traffic } = useTraffic();
  const [filter, setFilter] = useState<Filter>("ALL");
  const [selectedCallsign, select] = useSelectedCallsign();

  if (!traffic) return <p className="p-6 text-muted">Loading incoming flights…</p>;

  const count = (status: Filter) => (status === "ALL" ? traffic.inbound.length : traffic.inbound.filter((f) => f.status === status).length);
  const rows = traffic.inbound.filter((f) => filter === "ALL" || f.status === filter);
  const selected = traffic.inbound.find((f) => f.callsign === selectedCallsign) ?? rows[0];

  return (
    <main className="flex flex-1 flex-wrap items-start gap-4 p-4">
      <section aria-label="Incoming flights" className="min-w-0 flex-[999_1_760px] rounded-lg border border-line bg-panel">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-line px-[18px] py-4">
          <div className="flex flex-col gap-1">
            <h1 className="text-xl font-semibold">Incoming Flights</h1>
            <span className="text-[13px] text-muted">Aircraft entering Finnish airspace within the next 30 minutes</span>
          </div>
          <div role="group" aria-label="Filter by status" className="flex flex-wrap gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => setFilter(f.id)}
                className={`min-h-11 rounded-full border px-3.5 text-[13px] text-ink-strong ${
                  filter === f.id ? "border-accent bg-selected" : "border-line bg-transparent"
                }`}
              >
                {f.label} ({count(f.id)})
              </button>
            ))}
          </div>
        </div>
        <ClearAllHeld held={traffic.inbound.filter((f) => f.status === "HELD")} />
        <div className="overflow-x-auto">
          <div className="min-w-[816px]">
            <div className="flex text-xs text-muted">
              <div className={`grid flex-1 ${COLUMNS} gap-2 py-2.5 pl-[18px]`}>
                <span>Callsign</span><span>Route</span><span>Now over</span><span>Entry point</span><span>ETA</span><span>Status</span>
              </div>
              <span className="w-[96px]" aria-hidden />
            </div>
            <ul>
              {rows.map((f) => (
                <li key={f.flightId} className={`flex border-t border-row ${f.flightId === selected?.flightId ? "bg-selected" : ""}`}>
                  <button
                    type="button"
                    onClick={() => select(f.callsign)}
                    className={`grid min-h-[52px] flex-1 ${COLUMNS} items-center gap-2 pl-[18px] text-left text-sm`}
                  >
                    <span className="font-mono font-medium text-ink-strong">{f.callsign}</span>
                    <span className="font-mono text-dim">{f.origin.icao ?? "––––"} → {f.destination.icao ?? "––––"}</span>
                    <span className="text-dim">{f.currentCountry}</span>
                    <span className="font-mono text-dim">{f.entryPoint}</span>
                    <span className="font-mono">{utcTime(f.etaFirEntry)} UTC</span>
                    <span className="justify-self-start"><StatusBadge status={f.status} /></span>
                  </button>
                  <ShowOnMapLink callsign={f.callsign} className="w-[96px] justify-center" />
                </li>
              ))}
              {rows.length === 0 && <li className="border-t border-row px-[18px] py-4 text-sm text-muted">No aircraft with this status.</li>}
            </ul>
          </div>
        </div>
      </section>
      {selected && <Details flight={selected} />}
    </main>
  );
}
