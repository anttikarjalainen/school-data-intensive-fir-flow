/**
 * Static aviation reference data: Finnish airports and FIR entry points.
 * Airports are identified by ICAO codes and all times in the system are UTC
 * (see project work part 1, chapter 5).
 */
import type { LonLat } from "./geo";

export type Airport = { icao: string; name: string; position: LonLat };

/** Finnish airports drawn on the map. Coordinates are aerodrome reference points. */
export const FINNISH_AIRPORTS: Airport[] = [
  { icao: "EFHK", name: "Helsinki-Vantaa", position: [24.963, 60.317] },
  { icao: "EFTU", name: "Turku", position: [22.262, 60.514] },
  { icao: "EFTP", name: "Tampere-Pirkkala", position: [23.604, 61.414] },
  { icao: "EFPO", name: "Pori", position: [21.8, 61.462] },
  { icao: "EFMA", name: "Mariehamn", position: [19.898, 60.122] },
  { icao: "EFLP", name: "Lappeenranta", position: [28.144, 61.044] },
  { icao: "EFSA", name: "Savonlinna", position: [28.945, 61.943] },
  { icao: "EFJY", name: "Jyväskylä", position: [25.678, 62.399] },
  { icao: "EFKU", name: "Kuopio", position: [27.798, 63.007] },
  { icao: "EFJO", name: "Joensuu", position: [29.608, 62.663] },
  { icao: "EFVA", name: "Vaasa", position: [21.762, 63.051] },
  { icao: "EFKK", name: "Kokkola-Pietarsaari", position: [23.143, 63.721] },
  { icao: "EFKI", name: "Kajaani", position: [27.692, 64.285] },
  { icao: "EFOU", name: "Oulu", position: [25.355, 64.93] },
  { icao: "EFKE", name: "Kemi-Tornio", position: [24.582, 65.779] },
  { icao: "EFKS", name: "Kuusamo", position: [29.239, 65.988] },
  { icao: "EFRO", name: "Rovaniemi", position: [25.83, 66.565] },
  { icao: "EFKT", name: "Kittilä", position: [24.847, 67.701] },
  { icao: "EFET", name: "Enontekiö", position: [23.424, 68.363] },
  { icao: "EFIV", name: "Ivalo", position: [27.405, 68.607] },
];

export type EntryPoint = { name: string; sector: "South" | "West" | "North" | "East"; position: LonLat };

/**
 * Points on the FIR boundary where inbound traffic is handed over to Finland.
 * Names follow the five-letter waypoint convention, but the positions are
 * simplified demo positions placed on our approximate FIR boundary.
 */
export const FIR_ENTRY_POINTS: EntryPoint[] = [
  { name: "LAKUT", sector: "South", position: [24.6, 59.8] },
  { name: "TEVRA", sector: "South", position: [26.0, 59.95] },
  { name: "ORVIK", sector: "South", position: [22.2, 59.48] },
  { name: "VEKIN", sector: "West", position: [19.15, 60.2] },
  { name: "RENGU", sector: "West", position: [20.05, 61.8] },
  { name: "KVARK", sector: "West", position: [21.1, 63.55] },
  { name: "BOTNI", sector: "West", position: [22.75, 65.0] },
  { name: "SOPAN", sector: "North", position: [21.3, 69.3] },
  { name: "PEXEN", sector: "North", position: [26.0, 69.7] },
  { name: "NIRVO", sector: "North", position: [23.6, 67.4] },
  { name: "NEGIL", sector: "East", position: [31.6, 62.9] },
  { name: "SALLA", sector: "East", position: [29.9, 66.9] },
  { name: "VAALI", sector: "East", position: [27.8, 60.45] },
];

/** ICAO airport code: four capital letters, e.g. EFHK. */
export const ICAO_AIRPORT_PATTERN = /^[A-Z]{4}$/;
/** ICAO callsign: 2–8 capital letters or digits, e.g. FIN7KR. */
export const CALLSIGN_PATTERN = /^[A-Z0-9]{2,8}$/;

/** Formats a time as "18:04 UTC". */
export function formatUtcTime(date: Date | string, withSeconds = false): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const iso = d.toISOString();
  return `${iso.slice(11, withSeconds ? 19 : 16)} UTC`;
}

/** Flight level from altitude in feet, e.g. 24 000 ft → "FL240". */
export function flightLevel(altitudeFt: number): string {
  return `FL${String(Math.round(altitudeFt / 100)).padStart(3, "0")}`;
}
