/**
 * The traffic picture: aircraft inside the FIR (FIR DB) and aircraft
 * approaching it (Inbound DB), read in parallel and combined into one answer.
 * This is the API's job of "combining data from multiple databases"
 * (project work part 1, chapter 3.1).
 *
 * Reads use PostgreSQL's default READ COMMITTED isolation, which never blocks
 * on writers thanks to MVCC (chapter 4.3).
 */
import "server-only";
import { firDb, inboundDb } from "../db/connections";
import type { DomesticFlight, InboundFlight, TrafficPicture } from "../../shared/types";

type FlightRow = {
  flight_id: string; callsign: string;
  origin_airport: string | null; origin_name: string | null;
  destination_airport: string | null; destination_name: string | null;
  entry_time: Date | null; latitude: number; longitude: number; heading: number;
  altitude: number; speed: number; status: DomesticFlight["status"]; version: number;
};

type InboundRow = Omit<FlightRow, "entry_time" | "status"> & {
  current_country: string; entry_point: string; entry_sector: string; eta_fir_entry: Date;
  status: InboundFlight["status"]; last_changed_by_name: string | null; last_changed_at: Date | null;
};

const toDomestic = (r: FlightRow): DomesticFlight => ({
  flightId: r.flight_id,
  callsign: r.callsign,
  origin: { icao: r.origin_airport, name: r.origin_name },
  destination: { icao: r.destination_airport, name: r.destination_name },
  entryTime: r.entry_time?.toISOString() ?? null,
  latitude: r.latitude,
  longitude: r.longitude,
  heading: r.heading,
  altitudeFt: r.altitude,
  speedKt: r.speed,
  status: r.status,
  version: r.version,
});

export const toInbound = (r: InboundRow): InboundFlight => ({
  flightId: r.flight_id,
  callsign: r.callsign,
  origin: { icao: r.origin_airport, name: r.origin_name },
  destination: { icao: r.destination_airport, name: r.destination_name },
  currentCountry: r.current_country,
  entryPoint: r.entry_point,
  entrySector: r.entry_sector,
  etaFirEntry: r.eta_fir_entry.toISOString(),
  latitude: r.latitude,
  longitude: r.longitude,
  heading: r.heading,
  altitudeFt: r.altitude,
  speedKt: r.speed,
  status: r.status,
  version: r.version,
  lastChangedBy: r.last_changed_by_name,
  lastChangedAt: r.last_changed_at?.toISOString() ?? null,
});

export async function listInboundFlights(): Promise<InboundFlight[]> {
  const { rows } = await inboundDb().query<InboundRow>("SELECT * FROM inbound_flights ORDER BY eta_fir_entry");
  return rows.map(toInbound);
}

export async function getTrafficPicture(): Promise<TrafficPicture> {
  const [domestic, inbound] = await Promise.all([
    firDb().query<FlightRow>("SELECT * FROM flights ORDER BY callsign"),
    listInboundFlights(),
  ]);
  return { generatedAt: new Date().toISOString(), domestic: domestic.rows.map(toDomestic), inbound };
}
