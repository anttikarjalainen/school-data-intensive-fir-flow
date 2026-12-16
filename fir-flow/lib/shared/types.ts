/**
 * Shapes of the data that the API sends to the browser. Shared by the route
 * handlers (which produce them) and the client components (which render them).
 */
import type { DecodedMetar } from "./metar";

export type SessionUser = { userId: string; displayName: string; role: "ATC" };

export const ROLE_LABELS: Record<SessionUser["role"], string> = { ATC: "Air Traffic Controller" };

export type FlightPhase = "CLIMBING" | "CRUISING" | "DESCENDING";
export type InboundStatus = "PENDING" | "HELD" | "CLEARED";

type Airport = { icao: string | null; name: string | null };

/** Aircraft inside the Finland FIR (FIR DB). */
export type DomesticFlight = {
  flightId: string;
  callsign: string;
  origin: Airport;
  destination: Airport;
  entryTime: string | null;
  latitude: number;
  longitude: number;
  heading: number;
  altitudeFt: number;
  speedKt: number;
  status: FlightPhase;
  version: number;
};

/** Aircraft approaching the Finland FIR (Inbound DB). */
export type InboundFlight = {
  flightId: string;
  callsign: string;
  origin: Airport;
  destination: Airport;
  currentCountry: string;
  entryPoint: string;
  entrySector: string;
  etaFirEntry: string;
  latitude: number;
  longitude: number;
  heading: number;
  altitudeFt: number;
  speedKt: number;
  status: InboundStatus;
  version: number;
  lastChangedBy: string | null;
  lastChangedAt: string | null;
};

/** Everything the monitoring map and lists need, combined from both flight databases. */
export type TrafficPicture = {
  generatedAt: string;
  domestic: DomesticFlight[];
  inbound: InboundFlight[];
};

export type Decision = "clear" | "hold" | "override";

/** Why a decision was not saved: someone else changed the aircraft first. */
export type DecisionConflict = {
  callsign: string;
  currentStatus: InboundStatus;
  changedBy: string | null;
  changedAt: string | null;
  version: number;
};

export type FlightEvent = {
  eventId: string;
  eventType: string;
  description: string;
  eventTime: string;
  userName: string | null;
};

export type WeatherStation = { station: string; name: string; observedAt: string };

export type WeatherReport = WeatherStation & { decoded: DecodedMetar; source: string };

export type SnapshotInfo = { fetchedAt: string; sources: Record<string, string> };
