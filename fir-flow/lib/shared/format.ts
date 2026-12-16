/** Display formatting used by the UI. All operational times are UTC; local = Finnish time. */
import type { FlightPhase, InboundStatus } from "./types";

export const utcTime = (iso: string, withSeconds = false) => new Date(iso).toISOString().slice(11, withSeconds ? 19 : 16);

export const finnishLocalTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

export const utcDateTime = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC", weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  }).format(new Date(iso));

const PHASE_ARROW: Record<FlightPhase, string> = { CLIMBING: " ↑", DESCENDING: " ↓", CRUISING: "" };

/** 24 000 ft climbing → "FL240 ↑". */
export const flightLevelText = (altitudeFt: number, phase?: FlightPhase) =>
  `FL${String(Math.round(altitudeFt / 100)).padStart(3, "0")}${phase ? PHASE_ARROW[phase] : ""}`;

export const PHASE_LABEL: Record<FlightPhase, string> = { CLIMBING: "Climbing", CRUISING: "Cruising", DESCENDING: "Descending" };
export const STATUS_LABEL: Record<InboundStatus, string> = { PENDING: "Pending", HELD: "Held", CLEARED: "Cleared" };

export const airportText = (a: { icao: string | null; name: string | null }) =>
  a.icao ? (a.name ? `${a.name} (${a.icao})` : a.icao) : "Unknown";
