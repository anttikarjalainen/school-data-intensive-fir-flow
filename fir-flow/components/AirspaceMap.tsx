"use client";
/**
 * Interactive map of the Finland FIR (project work part 1, ch. 2.2.2).
 *
 * Plain SVG, no map library: country outlines (Natural Earth), the approximate
 * FIR boundary, airports, FIR entry points and the aircraft. Aircraft are
 * positioned from latitude/longitude with the projection in lib/shared/geo.ts
 * and glide between the 2-second updates with a CSS transition.
 */
import { memo } from "react";
import { COUNTRIES } from "@/lib/shared/basemap";
import { FINNISH_AIRPORTS, FIR_ENTRY_POINTS } from "@/lib/shared/aviation";
import { EFIN_FIR_BOUNDARY, type LonLat, createProjection } from "@/lib/shared/geo";
import { flightLevelText } from "@/lib/shared/format";
import type { DomesticFlight, InboundFlight } from "@/lib/shared/types";
import { STATUS_STYLE } from "./StatusBadge";

const { width, height, project } = createProjection(600);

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
    })),
    ...inbound
      .filter((f) => f.status !== "CLEARED") // cleared aircraft are shown from the FIR DB
      .map((f) => ({
        flightId: f.flightId,
        callsign: f.callsign,
        position: [f.longitude, f.latitude] as LonLat,
        heading: f.heading,
        label: flightLevelText(f.altitudeFt),
        color: STATUS_STYLE[f.status].color,
        held: f.status === "HELD",
        entryPoint: FIR_ENTRY_POINTS.find((p) => p.name === f.entryPoint)?.position ?? null,
      })),
  ];
}

const StaticLayers = memo(function StaticLayers() {
  return (
    <>
      {COUNTRY_SHAPES.map((c) => (
        <path
          key={c.name}
          d={c.d}
          fill={c.name === "Finland" ? "#13202A" : "#0F1820"}
          stroke={c.name === "Finland" ? "#3A5263" : "#22313C"}
          strokeWidth={c.name === "Finland" ? 1.2 : 0.8}
          strokeLinejoin="round"
        />
      ))}
      <path d={FIR_PATH} fill="none" stroke="#2F5361" strokeWidth="1" strokeDasharray="6 4" />
      <g fontFamily="var(--font-plex)" fontSize="12" letterSpacing="2" fill="#7D8F9C">
        {COUNTRY_LABELS.map((l) => {
          const [x, y] = project(l.at);
          return <text key={l.text} x={x} y={y}>{l.text}</text>;
        })}
      </g>
      <g>
        {FIR_ENTRY_POINTS.map((p) => {
          const [x, y] = project(p.position);
          return (
            <g key={p.name}>
              <path d={`M${x} ${y - 6} L${x + 6} ${y + 4} L${x - 6} ${y + 4} Z`} fill="#F2B33D" />
              <text x={x + 9} y={y + 4} fontFamily="var(--font-jetbrains)" fontSize="10" fill="#E2B866">{p.name}</text>
            </g>
          );
        })}
      </g>
      <g>
        {FINNISH_AIRPORTS.map((a) => {
          const [x, y] = project(a.position);
          return (
            <g key={a.icao}>
              <rect x={x - 4} y={y - 4} width="8" height="8" fill="#0D151B" stroke="#C6D3DC" strokeWidth="1.2" />
              <text x={x + 8} y={y - 5} fontFamily="var(--font-jetbrains)" fontSize="10" fill="#A9B8C3">{a.icao}</text>
            </g>
          );
        })}
      </g>
    </>
  );
});

type Props = {
  domestic: DomesticFlight[];
  inbound: InboundFlight[];
  selectedId: string | null;
  onSelect: (flightId: string) => void;
};

export function AirspaceMap({ domestic, inbound, selectedId, onSelect }: Props) {
  const aircraft = toMapAircraft(domestic, inbound);
  return (
    <svg
      role="img"
      aria-label="Map of Finland with airports, domestic traffic and incoming aircraft"
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto max-h-[calc(100vh-190px)] w-full"
    >
      <StaticLayers />

      {/* Inbound aircraft: dashed line to the entry point they will use. */}
      <g stroke="#F2B33D" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.5">
        {aircraft.filter((a) => a.entryPoint).map((a) => {
          const [x1, y1] = project(a.position);
          const [x2, y2] = project(a.entryPoint!);
          return <line key={a.flightId} x1={x1} y1={y1} x2={x2} y2={y2} />;
        })}
      </g>

      {aircraft.map((a) => {
        const [x, y] = project(a.position);
        const selected = a.flightId === selectedId;
        return (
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
            {a.held && <circle r="14" fill="none" stroke="#FF6F61" strokeWidth="1.5" strokeDasharray="3 3" />}
            {selected && <circle className="ping" r="16" fill="none" stroke={a.color} strokeWidth="1.5" />}
            <path d={AIRCRAFT_ICON} fill={a.color} transform={`rotate(${a.heading - 90}) translate(-11 -11) scale(0.92)`} />
            <g transform="translate(12 -32)">
              <rect width="58" height="28" rx="3" fill="rgba(11,17,22,0.85)" stroke={selected ? a.color : "#2A3B47"} />
              <text x="6" y="12" fontFamily="var(--font-jetbrains)" fontSize="11" fill={a.color}>{a.callsign}</text>
              <text x="6" y="24" fontFamily="var(--font-jetbrains)" fontSize="11" fill={a.color}>{a.label}</text>
            </g>
          </g>
        );
      })}
    </svg>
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
      {item("#FF6F61", "Held at boundary (holding pattern)")}
      <span className="flex items-center gap-2">
        <svg aria-hidden width="12" height="12" viewBox="0 0 12 12"><path d="M6 0 L12 10 L0 10 Z" fill="#F2B33D" /></svg>
        Entry point
      </span>
      <span className="flex items-center gap-2">
        <svg aria-hidden width="20" height="4"><line x1="0" y1="2" x2="20" y2="2" stroke="#2F5361" strokeDasharray="6 4" /></svg>
        FIR boundary (approx.)
      </span>
    </div>
  );
}
