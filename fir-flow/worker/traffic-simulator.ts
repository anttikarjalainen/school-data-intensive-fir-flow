/**
 * Traffic simulator: makes the aircraft from the data snapshot move.
 *
 * The snapshot is one moment in time, so without this the map would be
 * frozen. On every tick each aircraft is moved by dead reckoning: from its
 * current position, heading and ground speed we calculate where it is now.
 * This also demonstrates the "continuous updates while many screens read"
 * workload of project work part 1, table 1.
 *
 *   FIR DB (domestic traffic)
 *     - flies towards its destination if that is a Finnish airport,
 *       otherwise keeps its heading;
 *     - climbs to cruise level, descends on approach, and is removed when it
 *       lands or leaves the FIR (with an audit event);
 *     - a cleared aircraft that is still outside the FIR gets its entry time
 *       when it actually crosses the boundary.
 *
 *   Inbound DB (approaching traffic)
 *     - flies towards its FIR entry point and its ETA is updated;
 *     - if it reaches the boundary without clearance it flies the holding
 *       pattern of its entry point (lib/shared/holding.ts, the same racetrack
 *       the map draws) until a controller clears it.
 *
 * Position updates do NOT increase `version`. The version stands for
 * controller decisions; aircraft movement must not make the Hold / Grant
 * clearance buttons report false "someone changed this" conflicts.
 */
import { randomUUID } from "node:crypto";
import { firDb, inboundDb } from "../lib/server/db/connections";
import { FINNISH_AIRPORTS, FIR_ENTRY_POINTS } from "../lib/shared/aviation";
import { countryAt } from "../lib/shared/basemap";
import { type LonLat, bearingDeg, distanceNm, isInsideFinlandFir, movePoint } from "../lib/shared/geo";
import { HOLD, holdingPatternAt, nearestOnHold, pointOnHold } from "../lib/shared/holding";

const CRUISE_ALTITUDE_FT = 36000;
const CLIMB_RATE_FPM = 2000;
const GLIDE_FT_PER_NM = 318; // ≈ 3° descent path
const LANDING_DISTANCE_NM = 3;

const airportPosition = (icao: string | null) => FINNISH_AIRPORTS.find((a) => a.icao === icao)?.position ?? null;

type DomesticRow = {
  flight_id: string; callsign: string; destination_airport: string | null; latitude: number; longitude: number;
  heading: number; altitude: number; speed: number; status: string; entry_time: Date | null;
  estimated_entry_time: Date | null;
};

/**
 * New altitude and flight phase for one tick:
 *   - close to a Finnish destination: stay at or below a 3° descent path;
 *   - climbing: climb at 2 000 ft/min up to cruise level;
 *   - descending without a known destination: descend to 5 000 ft, then level off.
 */
function verticalProfile(f: DomesticRow, seconds: number, distanceToDestinationNm: number | null) {
  const minutes = seconds / 60;
  if (distanceToDestinationNm !== null && f.altitude > distanceToDestinationNm * GLIDE_FT_PER_NM) {
    return { altitude: Math.round(distanceToDestinationNm * GLIDE_FT_PER_NM), status: "DESCENDING" };
  }
  if (f.status === "CLIMBING") {
    const ceiling = Math.min(CRUISE_ALTITUDE_FT, (distanceToDestinationNm ?? Infinity) * GLIDE_FT_PER_NM);
    const altitude = Math.min(ceiling, f.altitude + CLIMB_RATE_FPM * minutes);
    return { altitude: Math.round(altitude), status: altitude >= ceiling ? "CRUISING" : "CLIMBING" };
  }
  if (f.status === "DESCENDING" && distanceToDestinationNm === null) {
    const altitude = Math.max(5000, f.altitude - 1500 * minutes);
    return { altitude: Math.round(altitude), status: altitude > 5000 ? "DESCENDING" : "CRUISING" };
  }
  return { altitude: f.altitude, status: f.status };
}

async function recordSystemEvent(flight: DomesticRow, type: "ENTERED_FIR" | "LEFT_FIR" | "LANDED", description: string) {
  await firDb().query(
    `INSERT INTO flight_events (event_id, flight_id, callsign, event_type, description, event_time)
     VALUES ($1, $2, $3, $4, $5, now())`,
    [randomUUID(), flight.flight_id, flight.callsign, type, description],
  );
}

export async function advanceDomesticTraffic(seconds: number) {
  const { rows } = await firDb().query<DomesticRow>("SELECT * FROM flights");
  for (const f of rows) {
    const destination = airportPosition(f.destination_airport);
    const current: LonLat = [f.longitude, f.latitude];
    const distanceToDestination = destination ? distanceNm(current, destination) : null;

    if (distanceToDestination !== null && distanceToDestination < LANDING_DISTANCE_NM) {
      await firDb().query("DELETE FROM flights WHERE flight_id = $1", [f.flight_id]);
      await recordSystemEvent(f, "LANDED", `${f.callsign} landed at ${f.destination_airport}`);
      continue;
    }

    const heading = destination ? bearingDeg(current, destination) : f.heading;
    const position = movePoint(current, heading, (f.speed * seconds) / 3600);
    const inside = isInsideFinlandFir(position);
    const hasBeenInside = f.entry_time !== null || f.estimated_entry_time === null;

    if (!inside && hasBeenInside) {
      await firDb().query("DELETE FROM flights WHERE flight_id = $1", [f.flight_id]);
      await recordSystemEvent(f, "LEFT_FIR", `${f.callsign} left the Finland FIR`);
      continue;
    }

    const { altitude, status } = verticalProfile(f, seconds, distanceToDestination);
    const enteredNow = inside && f.entry_time === null && f.estimated_entry_time !== null;
    await firDb().query(
      `UPDATE flights
          SET latitude = $2, longitude = $3, heading = $4, altitude = $5, status = $6,
              entry_time = CASE WHEN $7 THEN now() ELSE entry_time END, updated_at = now()
        WHERE flight_id = $1`,
      [f.flight_id, position[1], position[0], heading, altitude, status, enteredNow],
    );
    if (enteredNow) await recordSystemEvent(f, "ENTERED_FIR", `${f.callsign} entered the Finland FIR`);
  }
}

type InboundRow = {
  flight_id: string; entry_point: string; status: string; latitude: number; longitude: number; heading: number; speed: number;
};

export async function advanceInboundTraffic(seconds: number) {
  const { rows } = await inboundDb().query<InboundRow>(
    "SELECT flight_id, entry_point, status, latitude, longitude, heading, speed FROM inbound_flights WHERE status <> 'CLEARED'",
  );
  for (const f of rows) {
    const entryPoint = FIR_ENTRY_POINTS.find((p) => p.name === f.entry_point)?.position;
    const hold = holdingPatternAt(f.entry_point);
    if (!entryPoint || !hold) continue;
    const current: LonLat = [f.longitude, f.latitude];
    const remainingNm = distanceNm(current, entryPoint);
    const stepNm = (f.speed * seconds) / 3600;
    const onPattern = nearestOnHold(hold, current);

    let heading: number;
    let position: LonLat;
    if (onPattern.offNm < 0.5) {
      // Already in the hold: keep flying the racetrack at holding speed.
      ({ position, headingDeg: heading } = pointOnHold(hold, onPattern.alongNm + (HOLD.speedKt * seconds) / 3600));
    } else if (remainingNm <= stepNm) {
      // Reaches the entry point without clearance during this tick: enter the hold at the fix.
      ({ position, headingDeg: heading } = pointOnHold(hold, stepNm - remainingNm));
    } else {
      heading = bearingDeg(current, entryPoint);
      position = movePoint(current, heading, stepNm);
    }
    const minutesToEntry = (distanceNm(position, entryPoint) / f.speed) * 60;

    await inboundDb().query(
      `UPDATE inbound_flights
          SET latitude = $2, longitude = $3, heading = $4, current_country = $5,
              eta_fir_entry = now() + make_interval(secs => $6)
        WHERE flight_id = $1`,
      [f.flight_id, position[1], position[0], heading, countryAt(position), minutesToEntry * 60],
    );
  }
}
