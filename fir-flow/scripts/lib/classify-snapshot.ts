/**
 * Splits the raw flight snapshot into the two horizontal fragments described in
 * project work part 1, chapter 3.3:
 *
 *   - FIR fragment     – aircraft already inside the Finland FIR  → FIR DB
 *   - Inbound fragment – aircraft outside the FIR that will cross its boundary
 *                        within the next 30 minutes (FR3)           → Inbound DB
 *
 * Aircraft that are neither (e.g. flying away from Finland) are dropped.
 */
import {
  type LonLat,
  bearingDeg,
  distanceNm,
  isInsideFinlandFir,
  movePoint,
} from "../../lib/shared/geo";
import { FIR_ENTRY_POINTS, type EntryPoint } from "../../lib/shared/aviation";
import { countryAt } from "../../lib/shared/basemap";
import type { SnapshotFlight } from "../fetch-snapshot";

const LOOKAHEAD_MINUTES = 30;
const STEP_SECONDS = 20;
const MS_TO_KT = 1.943844;
const M_TO_FT = 3.28084;
const MS_TO_FPM = 196.8504;

export type FlightPhase = "CLIMBING" | "CRUISING" | "DESCENDING";

type CommonFields = {
  flightId: string;
  callsign: string;
  origin: { icao: string; name: string } | null;
  destination: { icao: string; name: string } | null;
  position: LonLat;
  headingDeg: number;
  altitudeFt: number;
  speedKt: number;
  phase: FlightPhase;
};

export type FirFlight = CommonFields;

export type InboundFlight = CommonFields & {
  currentCountry: string;
  entryPoint: EntryPoint;
  minutesToEntry: number;
};

/** Vertical rate above ±500 ft/min counts as climbing / descending. */
function phaseFrom(verticalRateMs: number | null): FlightPhase {
  const fpm = (verticalRateMs ?? 0) * MS_TO_FPM;
  if (fpm > 500) return "CLIMBING";
  if (fpm < -500) return "DESCENDING";
  return "CRUISING";
}

function nearestEntryPoint(point: LonLat): EntryPoint {
  return FIR_ENTRY_POINTS.reduce((best, candidate) =>
    distanceNm(point, candidate.position) < distanceNm(point, best.position) ? candidate : best,
  );
}

/**
 * Flies the aircraft forward and returns where and when it first crosses into
 * the FIR, or null if that does not happen within 30 minutes.
 *
 * If the destination is known, the aircraft is assumed to follow the great
 * circle towards it (it may still be turning towards Finland). Otherwise it is
 * assumed to keep its current track.
 */
function predictFirEntry(start: LonLat, headingDeg: number, speedKt: number, destination: LonLat | null) {
  const stepNm = (speedKt * STEP_SECONDS) / 3600;
  let position = start;
  for (let seconds = STEP_SECONDS; seconds <= LOOKAHEAD_MINUTES * 60; seconds += STEP_SECONDS) {
    const heading = destination ? bearingDeg(position, destination) : headingDeg;
    if (destination && distanceNm(position, destination) < stepNm) return null; // lands before entering
    position = movePoint(position, heading, stepNm);
    if (isInsideFinlandFir(position)) return { position, minutes: seconds / 60 };
  }
  return null;
}

/**
 * adsbdb returns the route usually flown under a callsign, which is sometimes
 * outdated or reversed (the return flight uses the same callsign). A route is
 * trusted only if the aircraft is roughly heading towards its destination, or
 * is already so close that it is manoeuvring for landing.
 */
function routeLooksPlausible(f: SnapshotFlight): boolean {
  if (!f.route || f.trueTrackDeg === null) return false;
  const position: LonLat = [f.longitude, f.latitude];
  const destination: LonLat = [f.route.destination.longitude, f.route.destination.latitude];
  const climbing = (f.verticalRateMs ?? 0) * MS_TO_FPM > 500;
  // Climbing right next to the "destination" means it just departed from there.
  if (distanceNm(position, destination) < 15) return !climbing;
  const offTrack = Math.abs(((bearingDeg(position, destination) - f.trueTrackDeg + 540) % 360) - 180);
  return offTrack <= 90;
}

function toCommonFields(raw: SnapshotFlight): CommonFields | null {
  const { velocityMs, trueTrackDeg, baroAltitudeM } = raw;
  if (velocityMs === null || trueTrackDeg === null || baroAltitudeM === null) return null;
  const f = routeLooksPlausible(raw) ? raw : { ...raw, route: null };
  return {
    flightId: f.icao24,
    callsign: f.callsign,
    origin: f.route ? { icao: f.route.origin.icao, name: f.route.origin.municipality ?? f.route.origin.name } : null,
    destination: f.route
      ? { icao: f.route.destination.icao, name: f.route.destination.municipality ?? f.route.destination.name }
      : null,
    position: [f.longitude, f.latitude],
    headingDeg: trueTrackDeg,
    altitudeFt: Math.max(0, Math.round(baroAltitudeM * M_TO_FT)),
    speedKt: Math.round(velocityMs * MS_TO_KT),
    phase: phaseFrom(f.verticalRateMs),
  };
}

export function classifySnapshot(flights: SnapshotFlight[]) {
  const fir: FirFlight[] = [];
  const inbound: InboundFlight[] = [];

  for (const raw of flights) {
    const flight = toCommonFields(raw);
    if (!flight || flight.speedKt < 60) continue; // ignore helicopters / taxiing reports
    const trustedRoute = flight.destination ? raw.route : null;

    if (isInsideFinlandFir(flight.position)) {
      fir.push(flight);
      continue;
    }
    const destination: LonLat | null = trustedRoute
      ? [trustedRoute.destination.longitude, trustedRoute.destination.latitude]
      : null;
    const entry = predictFirEntry(flight.position, flight.headingDeg, flight.speedKt, destination);
    if (entry) {
      inbound.push({
        ...flight,
        currentCountry: countryAt(flight.position),
        entryPoint: nearestEntryPoint(entry.position),
        minutesToEntry: entry.minutes,
      });
    }
  }
  return { fir, inbound };
}
