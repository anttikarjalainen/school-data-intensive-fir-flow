"use client";
/**
 * Interactive map of the Finland FIR (project work part 1, ch. 2.2.2).
 *
 * Plain SVG, no map library: country outlines (Natural Earth), the approximate
 * FIR boundary, airports, FIR entry points and the aircraft. Aircraft are
 * positioned from latitude/longitude with the projection in lib/shared/geo.ts
 * and glide between the 2-second updates with a CSS transition.
 *
 * The map opens on Finland and can be zoomed and moved (useMapView), so that
 * inbound aircraft far outside Finland can be seen too.
 *
 * A held aircraft gets the holding pattern of its entry point drawn: the same
 * racetrack the worker makes it fly (lib/shared/holding.ts).
 */
import { memo, useRef, useState } from "react";
import { COUNTRIES } from "@/lib/shared/basemap";
import { FINNISH_AIRPORTS, FIR_ENTRY_POINTS } from "@/lib/shared/aviation";
import { EFIN_FIR_BOUNDARY, type LonLat, createProjection } from "@/lib/shared/geo";
import { holdingPatternAt, isHolding } from "@/lib/shared/holding";
import { flightLevelText } from "@/lib/shared/format";
import type { DomesticFlight, InboundFlight } from "@/lib/shared/types";
import { STATUS_STYLE } from "./StatusBadge";
import { useMapView } from "./useMapView";

// Finland (MAP_BOUNDS) is 600 units wide. The sizes of icons and text below are
// for that default view; when zoomed they are multiplied by `unit` to stay the same size.
const { project, home: HOME_VIEW, world: WORLD_VIEW } = createProjection(600);

const ringPath = (ring: LonLat[]) =>
  ring.map((p, i) => `${i === 0 ? "M" : "L"}${project(p).map((n) => n.toFixed(1)).join(" ")}`).join(" ") + " Z";

// Static layers are computed once when the module loads.
const COUNTRY_SHAPES = COUNTRIES.map((c) => ({ name: c.name, d: c.rings.map(ringPath).join(" ") }));
const FIR_PATH = ringPath(EFIN_FIR_BOUNDARY);
const COUNTRY_LABELS: { text: string; at: LonLat }[] = [
  { text: "SWEDEN", at: [16.2, 64.2] },
  { text: "NORWAY", at: [22.6, 70.1] },
  { text: "RUSSIA", at: [31.4, 65.5] },
  { text: "ESTONIA", at: [25.6, 58.75] },
  { text: "LATVIA", at: [24.6, 56.9] },
  { text: "DENMARK", at: [8.9, 56.2] },
];

/** Aircraft silhouette pointing east; rotated by (heading − 90°). */
const AIRCRAFT_ICON = "M22 12 L13 10 L9 3 H7 L9 10 H4 L2.5 7.5 H1 L2 12 L1 16.5 H2.5 L4 14 H9 L7 21 H9 L13 14 Z";

type MapAircraft = {
  flightId: string;
  callsign: string;
  position: LonLat;
  heading: number;
  label: string;
  color: string;
  held: boolean;
  entryPoint: LonLat | null;
  /** Entry point whose holding pattern is drawn: HELD aircraft, and PENDING ones already circling there. */
  holdAt: string | null;
};

function toMapAircraft(domestic: DomesticFlight[], inbound: InboundFlight[]): MapAircraft[] {
  return [
    ...domestic.map((f) => ({
      flightId: f.flightId,
      callsign: f.callsign,
      position: [f.longitude, f.latitude] as LonLat,
      heading: f.heading,
      label: flightLevelText(f.altitudeFt, f.status),
      color: STATUS_STYLE.DOMESTIC.color,
      held: false,
      entryPoint: null,
      holdAt: null,
    })),
    ...inbound
      // A cleared aircraft is drawn from the FIR DB; the caller only passes one that is still being transferred.
      .filter((f) => !domestic.some((d) => d.flightId === f.flightId))
      .map((f) => ({
        flightId: f.flightId,
        callsign: f.callsign,
        position: [f.longitude, f.latitude] as LonLat,
        heading: f.heading,
        label: flightLevelText(f.altitudeFt),
        color: STATUS_STYLE[f.status].color,
        held: f.status === "HELD",
        entryPoint: f.status === "CLEARED" ? null : (FIR_ENTRY_POINTS.find((p) => p.name === f.entryPoint)?.position ?? null),
        holdAt: showsHold(f) ? f.entryPoint : null,
      })),
  ];
}

/** Countries, FIR boundary, entry points and airports. Redrawn only when the zoom changes. */
function showsHold(f: InboundFlight): boolean {
  if (f.status === "HELD") return true;
  const pattern = holdingPatternAt(f.entryPoint);
  return pattern !== null && isHolding(pattern, [f.longitude, f.latitude]);
}

const HOLD_PATHS = new Map(
  FIR_ENTRY_POINTS.map((p) => {
    const pattern = holdingPatternAt(p.name);
    return [p.name, pattern ? ringPath(pattern.samples.map((s) => s.position)) : ""];
  }),
);

/** Holding patterns in use, one per entry point; red if any aircraft there is HELD. */
function HoldingPatterns({ aircraft, unit }: { aircraft: MapAircraft[]; unit: number }) {
  const byEntryPoint = new Map<string, boolean>();
  for (const a of aircraft) if (a.holdAt) byEntryPoint.set(a.holdAt, (byEntryPoint.get(a.holdAt) ?? false) || a.held);
  return (
    <g fill="none" strokeWidth={1.6 * unit} strokeDasharray={`${5 * unit} ${3 * unit}`} strokeLinejoin="round">
      {[...byEntryPoint].map(([name, held]) => (
        <path key={name} d={HOLD_PATHS.get(name)} stroke={held ? "#FF6F61" : "#F2B33D"}>
          <title>{`Holding pattern at ${name}`}</title>
        </path>
      ))}
    </g>
  );
}

const StaticLayers = memo(function StaticLayers({ unit }: { unit: number }) {
  // Places a marker at a map point, drawn at the same size at every zoom.
  const at = (position: LonLat) => {
    const [x, y] = project(position);
    return `translate(${x} ${y}) scale(${unit})`;
  };
  return (
    <>
      {COUNTRY_SHAPES.map((c) => (
        <path
          key={c.name}
          d={c.d}
          fill={c.name === "Finland" ? "#13202A" : "#0F1820"}
          stroke={c.name === "Finland" ? "#3A5263" : "#22313C"}
          strokeWidth={(c.name === "Finland" ? 1.2 : 0.8) * unit}
          strokeLinejoin="round"
        />
      ))}
      <path d={FIR_PATH} fill="none" stroke="#2F5361" strokeWidth={unit} strokeDasharray={`${6 * unit} ${4 * unit}`} />
      <g fontFamily="var(--font-plex)" fontSize={12 * unit} letterSpacing={2 * unit} fill="#7D8F9C">
        {COUNTRY_LABELS.map((l) => {
          const [x, y] = project(l.at);
          return <text key={l.text} x={x} y={y}>{l.text}</text>;
        })}
      </g>
      <g>
        {FIR_ENTRY_POINTS.map((p) => (
          <g key={p.name} transform={at(p.position)}>
            <path d="M0 -6 L6 4 L-6 4 Z" fill="#F2B33D" />
            <text x="9" y="4" fontFamily="var(--font-jetbrains)" fontSize="10" fill="#E2B866">{p.name}</text>
          </g>
        ))}
      </g>
      <g>
        {FINNISH_AIRPORTS.map((a) => (
          <g key={a.icao} transform={at(a.position)}>
            <rect x="-4" y="-4" width="8" height="8" fill="#0D151B" stroke="#C6D3DC" strokeWidth="1.2" />
            <text x="8" y="-5" fontFamily="var(--font-jetbrains)" fontSize="10" fill="#A9B8C3">{a.icao}</text>
          </g>
        ))}
      </g>
    </>
  );
});

function MapButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid size-9 place-items-center rounded-md border border-line bg-bar/90 font-mono text-lg text-ink-strong hover:border-accent hover:text-accent"
    >
      {children}
    </button>
  );
}

type Props = {
  domestic: DomesticFlight[];
  inbound: InboundFlight[];
  selectedId: string | null;
  onSelect: (flightId: string) => void;
};

export function AirspaceMap({ domestic, inbound, selectedId, onSelect }: Props) {
  const aircraft = toMapAircraft(domestic, inbound);
  const svgRef = useRef<SVGSVGElement>(null);
  const map = useMapView(svgRef, HOME_VIEW, WORLD_VIEW);
  const { view, unit } = map;

  // When another aircraft is selected (on the map, in a list or with a
  // "Show on map" link), move the map so that it is visible.
  const [shownId, setShownId] = useState<string | null>(null);
  if (selectedId !== shownId) {
    const target = aircraft.find((a) => a.flightId === selectedId);
    if (target || !selectedId) setShownId(selectedId); // wait until the traffic has loaded
    if (target) map.showPoint(project(target.position));
  }

  const fitAll = () =>
    map.fit(aircraft.flatMap((a) => [project(a.position), ...(a.entryPoint ? [project(a.entryPoint)] : [])]));

  return (
    <div className="relative w-full">
      <svg
        ref={svgRef}
        role="img"
        aria-label="Map of Finland with airports, domestic traffic and incoming aircraft. Scroll to zoom, drag to move."
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        className="block h-auto max-h-[calc(100vh-190px)] w-full cursor-grab touch-none select-none active:cursor-grabbing"
        {...map.pointerHandlers}
      >
        <StaticLayers unit={unit} />

        {/* Inbound aircraft: dashed line to the entry point they will use. */}
        <g stroke="#F2B33D" strokeWidth={1.2 * unit} strokeDasharray={`${4 * unit} ${4 * unit}`} opacity="0.5">
          {aircraft.filter((a) => a.entryPoint).map((a) => {
            const [x1, y1] = project(a.position);
            const [x2, y2] = project(a.entryPoint!);
            return <line key={a.flightId} x1={x1} y1={y1} x2={x2} y2={y2} />;
          })}
        </g>

        <HoldingPatterns aircraft={aircraft} unit={unit} />

        {aircraft.map((a) => {
          const [x, y] = project(a.position);
          const selected = a.flightId === selectedId;
          return (
            // The outer group moves (with the CSS glide); the inner group keeps the size constant.
            <g
              key={a.flightId}
              className="aircraft"
              style={{ transform: `translate(${x}px, ${y}px)` }}
              role="button"
              tabIndex={0}
              aria-label={`Select ${a.callsign}`}
              aria-pressed={selected}
              onClick={() => onSelect(a.flightId)}
              onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(a.flightId)}
              cursor="pointer"
            >
              <g transform={`scale(${unit})`}>
                {a.held && <circle r="14" fill="none" stroke="#FF6F61" strokeWidth="1.5" strokeDasharray="3 3" />}
                {selected && <circle className="ping" r="16" fill="none" stroke={a.color} strokeWidth="1.5" />}
                <path d={AIRCRAFT_ICON} fill={a.color} transform={`rotate(${a.heading - 90}) translate(-11 -11) scale(0.92)`} />
                <g transform="translate(12 -32)">
                  <rect width="58" height="28" rx="3" fill="rgba(11,17,22,0.85)" stroke={selected ? a.color : "#2A3B47"} />
                  <text x="6" y="12" fontFamily="var(--font-jetbrains)" fontSize="11" fill={a.color}>{a.callsign}</text>
                  <text x="6" y="24" fontFamily="var(--font-jetbrains)" fontSize="11" fill={a.color}>{a.label}</text>
                </g>
              </g>
            </g>
          );
        })}
      </svg>

      <div className="absolute top-3 right-3 flex flex-col gap-1.5">
        <MapButton label="Zoom in" onClick={map.zoomIn}>+</MapButton>
        <MapButton label="Zoom out" onClick={map.zoomOut}>−</MapButton>
        <MapButton label="Show all aircraft" onClick={fitAll}>
          <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M1 5V1h4M11 1h4v4M15 11v4h-4M5 15H1v-4" />
          </svg>
        </MapButton>
        <MapButton label="Back to Finland" onClick={map.reset}>
          <svg aria-hidden width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
            <path d="M2 7.5 8 2l6 5.5M4 6.5V14h8V6.5" />
          </svg>
        </MapButton>
      </div>
    </div>
  );
}

export function MapLegend() {
  const item = (color: string, text: string) => (
    <span className="flex items-center gap-2">
      <svg aria-hidden width="16" height="16" viewBox="0 0 24 24"><path d={AIRCRAFT_ICON} fill={color} /></svg>
      {text}
    </span>
  );
  return (
    <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-line px-[18px] py-3 text-[13px] text-dim">
      {item("#5CC8D6", "Finnish traffic")}
      {item("#F2B33D", "Pending clearance")}
      {item("#FF6F61", "Held at boundary")}
      <span className="flex items-center gap-2">
        <svg aria-hidden width="22" height="12" viewBox="0 0 22 12">
          <rect x="1" y="1" width="20" height="10" rx="5" fill="none" stroke="#FF6F61" strokeWidth="1.4" strokeDasharray="3 2" />
        </svg>
        Holding pattern
      </span>
      <span className="flex items-center gap-2">
        <svg aria-hidden width="12" height="12" viewBox="0 0 12 12"><path d="M6 0 L12 10 L0 10 Z" fill="#F2B33D" /></svg>
        Entry point
      </span>
      <span className="flex items-center gap-2">
        <svg aria-hidden width="20" height="4"><line x1="0" y1="2" x2="20" y2="2" stroke="#2F5361" strokeDasharray="6 4" /></svg>
        FIR boundary (approx.)
      </span>
      <span className="ml-auto text-muted">Scroll to zoom · drag to move</span>
    </div>
  );
}
