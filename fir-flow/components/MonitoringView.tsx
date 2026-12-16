"use client";
/**
 * Flight Monitoring – the primary operational view (project work part 1, ch. 2.2.2):
 * map, selected aircraft panel, Finnish traffic list and approaching aircraft list.
 */
import Link from "next/link";
import { AirspaceMap, MapLegend } from "./AirspaceMap";
import { DecisionPanel } from "./DecisionPanel";
import { FlightEventLog } from "./FlightEventLog";
import { StatusBadge, STATUS_STYLE } from "./StatusBadge";
import { useTraffic } from "./TrafficProvider";
import { useSelectedCallsign } from "./useSelectedFlight";
import { airportText, finnishLocalTime, flightLevelText, PHASE_LABEL, STATUS_LABEL, utcTime } from "@/lib/shared/format";
import type { DomesticFlight, InboundFlight, TrafficPicture } from "@/lib/shared/types";

/** How long a cleared aircraft may wait for the outbox relay before we stop showing it from the Inbound DB. */
const TRANSFER_GRACE_MS = 15_000;

/**
 * A cleared aircraft moves from the Inbound DB to the FIR DB through the outbox
 * relay, which takes up to about a second. Until the FIR DB has it (same
 * flight_id), keep showing the Inbound DB row, so the aircraft does not blink
 * off the map and the selected panel does not empty. The time limit stops
 * aircraft that have since landed or left from coming back.
 */
function isBeingTransferred(flight: InboundFlight, traffic: TrafficPicture): boolean {
  if (traffic.domestic.some((d) => d.flightId === flight.flightId) || !flight.lastChangedAt) return false;
  return new Date(traffic.generatedAt).getTime() - new Date(flight.lastChangedAt).getTime() < TRANSFER_GRACE_MS;
}

function Panel({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <section aria-label={label} className={`rounded-lg border border-line bg-panel ${className}`}>
      {children}
    </section>
  );
}

function PanelHeader({ title, aside }: { title: string; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-[18px] py-3.5">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {aside}
    </div>
  );
}

function Field({ label, value, mono = true }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className={`mt-0.5 ${mono ? "font-mono" : ""}`}>{value}</dd>
    </div>
  );
}

function DomesticDetails({ flight }: { flight: DomesticFlight }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-mono text-2xl font-bold text-accent">{flight.callsign}</h2>
        <StatusBadge phase={flight.status} />
      </div>
      <p className="text-base">
        {airportText(flight.origin)} <span className="text-muted">→</span> {airportText(flight.destination)}
      </p>
      <dl className="grid grid-cols-3 gap-x-4 gap-y-3 text-sm">
        <Field label="Flight level" value={flightLevelText(flight.altitudeFt, flight.status)} />
        <Field label="Ground speed" value={`${flight.speedKt} kt`} />
        <Field
          label="Entered airspace"
          value={
            flight.entryTime
              ? `${utcTime(flight.entryTime)} UTC`
              : flight.origin.icao?.startsWith("EF")
                ? `Departed ${flight.origin.icao}`
                : "Unknown"
          }
        />
      </dl>
      <FlightEventLog flightId={flight.flightId} version={flight.version} />
    </>
  );
}

function InboundDetails({ flight }: { flight: InboundFlight }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-mono text-2xl font-bold" style={{ color: STATUS_STYLE[flight.status].color }}>
          {flight.callsign}
        </h2>
        <StatusBadge status={flight.status} />
      </div>
      <p className="text-base">
        {airportText(flight.origin)} <span className="text-muted">→</span> {airportText(flight.destination)}
      </p>
      <dl className="grid grid-cols-3 gap-x-4 gap-y-3 text-sm">
        <Field label="Flight level" value={flightLevelText(flight.altitudeFt)} />
        <Field label="Entry point" value={flight.entryPoint} />
        <Field label="Estimated entry" value={`${utcTime(flight.etaFirEntry)} UTC (${finnishLocalTime(flight.etaFirEntry)} local)`} />
      </dl>
      <DecisionPanel key={flight.flightId} flight={flight} />
      <FlightEventLog flightId={flight.flightId} version={flight.version} />
    </>
  );
}

const rowClass = (selected: boolean) =>
  `grid min-h-11 w-full items-center gap-2 px-[18px] text-left text-sm ${selected ? "bg-selected" : "hover:bg-selected/60"}`;

export function MonitoringView() {
  const { traffic } = useTraffic();
  const [selectedCallsign, select] = useSelectedCallsign();

  if (!traffic) return <p className="p-6 text-muted">Loading traffic…</p>;

  const approaching = traffic.inbound.filter((f) => f.status !== "CLEARED" || isBeingTransferred(f, traffic));
  const pendingCount = approaching.filter((f) => f.status === "PENDING").length;
  const domesticSelected = traffic.domestic.find((f) => f.callsign === selectedCallsign);
  const inboundSelected = approaching.find((f) => f.callsign === selectedCallsign);
  const selectedId = domesticSelected?.flightId ?? inboundSelected?.flightId ?? null;
  const selectById = (flightId: string) => {
    const flight = [...traffic.domestic, ...approaching].find((f) => f.flightId === flightId);
    if (flight) select(flight.callsign);
  };

  return (
    <main className="flex flex-1 flex-wrap items-start gap-4 p-4">
      <Panel label="Finnish airspace" className="min-w-0 flex-[1_1_600px]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-[18px] py-3.5">
          <h1 className="text-base font-semibold">Finnish airspace</h1>
          <span className="text-[13px] text-muted">
            {traffic.domestic.length} aircraft in Finnish airspace · {pendingCount} pending clearance
          </span>
        </div>
        <div className="flex justify-center p-2">
          <AirspaceMap domestic={traffic.domestic} inbound={approaching} selectedId={selectedId} onSelect={selectById} />
        </div>
        <MapLegend />
      </Panel>

      <div className="flex min-w-0 flex-[1_1_460px] flex-col gap-4">
        <Panel label="Selected aircraft" className="flex flex-col gap-3.5 px-[18px] py-4">
          {domesticSelected ? (
            <DomesticDetails flight={domesticSelected} />
          ) : inboundSelected ? (
            <InboundDetails flight={inboundSelected} />
          ) : (
            <p className="text-sm text-muted">Select an aircraft on the map or in a list to see its details.</p>
          )}
        </Panel>

        <Panel label="Finnish traffic">
          <PanelHeader title="Finnish traffic" aside={<span className="text-[13px] text-muted">{traffic.domestic.length} aircraft</span>} />
          <ul>
            {traffic.domestic.map((f) => (
              <li key={f.flightId} className="border-t border-row first:border-t-0">
                <button
                  type="button"
                  onClick={() => select(f.callsign)}
                  className={`${rowClass(f.callsign === selectedCallsign)} grid-cols-[96px_minmax(0,1fr)_110px_72px]`}
                >
                  <span className="font-mono font-medium text-ink-strong">{f.callsign}</span>
                  <span className="font-mono text-dim">{f.origin.icao ?? "––––"} → {f.destination.icao ?? "––––"}</span>
                  <span className="text-accent">{PHASE_LABEL[f.status]}</span>
                  <span className="font-mono text-dim">{flightLevelText(f.altitudeFt, f.status).slice(2)}</span>
                </button>
              </li>
            ))}
            {traffic.domestic.length === 0 && <li className="px-[18px] py-3 text-sm text-muted">No aircraft in the FIR.</li>}
          </ul>
        </Panel>

        <Panel label="Approaching airspace">
          <PanelHeader
            title="Approaching airspace"
            aside={<Link href="/incoming" className="text-[13px] text-accent">All incoming flights →</Link>}
          />
          <ul>
            {approaching.map((f) => (
              <li key={f.flightId} className="border-t border-row first:border-t-0">
                <button
                  type="button"
                  onClick={() => select(f.callsign)}
                  className={`${rowClass(f.callsign === selectedCallsign)} grid-cols-[96px_minmax(0,1fr)_110px_72px]`}
                >
                  <span className="font-mono font-medium" style={{ color: STATUS_STYLE[f.status].color }}>{f.callsign}</span>
                  <span className="font-mono text-dim">{f.origin.icao ?? "––––"} → {f.destination.icao ?? "––––"}</span>
                  <span style={{ color: STATUS_STYLE[f.status].color }}>{STATUS_LABEL[f.status]}</span>
                  <span className="font-mono text-dim">{utcTime(f.etaFirEntry)}</span>
                </button>
              </li>
            ))}
            {approaching.length === 0 && <li className="px-[18px] py-3 text-sm text-muted">No aircraft approaching.</li>}
          </ul>
        </Panel>
      </div>
    </main>
  );
}
