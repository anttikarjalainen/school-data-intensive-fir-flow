/**
 * Loads the saved data snapshot (data/snapshot/) into the three databases.
 *
 *   npm run db:seed            – loads data only if the databases are empty
 *   npm run db:seed -- --reset – empties the databases first (demo reset)
 *
 * The snapshot is one moment in time. Times are shifted so that the snapshot
 * moment becomes "now": an aircraft that was 12 minutes from the FIR boundary
 * when the data was fetched is 12 minutes away when the seed runs.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { closeAllConnections, weatherDb } from "../lib/server/db/connections";
import { FINNISH_AIRPORTS } from "../lib/shared/aviation";
import { type LonLat, isInsideFinlandFir, movePoint } from "../lib/shared/geo";
import { decodeMetar } from "../lib/shared/metar";
import { classifySnapshot, type FirFlight } from "./lib/classify-snapshot";
import type { SnapshotFlight, SnapshotMetar } from "./fetch-snapshot";

const SNAPSHOT_DIR = path.join(process.cwd(), "data", "snapshot");

/** Demo accounts for the mock sign-in. Part 1 defines one role: Air Traffic Controller. */
const USERS = [
  { userId: "jvirtanen", displayName: "J. Virtanen", email: "j.virtanen@firflow.example" },
  { userId: "akorhonen", displayName: "A. Korhonen", email: "a.korhonen@firflow.example" },
  { userId: "mnieminen", displayName: "M. Nieminen", email: "m.nieminen@firflow.example" },
];

const readJson = async <T>(file: string): Promise<T> =>
  JSON.parse(await readFile(path.join(SNAPSHOT_DIR, file), "utf8")) as T;

async function connect(envName: string): Promise<Client> {
  const url = process.env[envName];
  if (!url) throw new Error(`Environment variable ${envName} is not set (see .env.example)`);
  const client = new Client({ connectionString: url });
  await client.connect();
  return client;
}

/**
 * The snapshot does not say when an aircraft entered the FIR. For aircraft that
 * came from abroad we estimate it by flying backwards until the boundary.
 * Aircraft that departed from a Finnish airport never "entered" (NULL).
 */
function estimateEntryTime(flight: FirFlight, now: Date): Date | null {
  if (!flight.origin || flight.origin.icao.startsWith("EF")) return null;
  const reverseHeading = (flight.headingDeg + 180) % 360;
  let position: LonLat = flight.position;
  for (let minutes = 1; minutes <= 120; minutes++) {
    position = movePoint(position, reverseHeading, flight.speedKt / 60);
    if (!isInsideFinlandFir(position)) return new Date(now.getTime() - minutes * 60_000);
  }
  return null;
}

async function seedFir(db: Client, flights: FirFlight[], now: Date) {
  for (const u of USERS) {
    await db.query("INSERT INTO users (user_id, display_name, role, email) VALUES ($1, $2, 'ATC', $3)", [
      u.userId, u.displayName, u.email,
    ]);
  }
  for (const f of flights) {
    await db.query(
      `INSERT INTO flights (flight_id, callsign, origin_airport, origin_name, destination_airport, destination_name,
         entry_time, latitude, longitude, heading, altitude, speed, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
      [
        f.flightId, f.callsign, f.origin?.icao ?? null, f.origin?.name ?? null, f.destination?.icao ?? null,
        f.destination?.name ?? null, estimateEntryTime(f, now), f.position[1], f.position[0],
        f.headingDeg % 360, f.altitudeFt, f.speedKt, f.phase,
      ],
    );
  }
}

async function seedInbound(db: Client, flights: ReturnType<typeof classifySnapshot>["inbound"], now: Date) {
  for (const f of flights) {
    await db.query(
      `INSERT INTO inbound_flights (flight_id, callsign, origin_airport, origin_name, destination_airport,
         destination_name, current_country, entry_point, entry_sector, eta_fir_entry,
         latitude, longitude, heading, altitude, speed)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
      [
        f.flightId, f.callsign, f.origin?.icao ?? null, f.origin?.name ?? null, f.destination?.icao ?? null,
        f.destination?.name ?? null, f.currentCountry, f.entryPoint.name, f.entryPoint.sector,
        new Date(now.getTime() + f.minutesToEntry * 60_000), f.position[1], f.position[0],
        f.headingDeg % 360, f.altitudeFt, f.speedKt,
      ],
    );
  }
}

async function seedWeather(metars: SnapshotMetar[], now: Date) {
  const weather = weatherDb().collection("weather");
  const documents = metars.map((m) => {
    const decoded = decodeMetar(m.raw);
    const airport = FINNISH_AIRPORTS.find((a) => a.icao === m.station);
    // Each document keeps the raw report plus whatever could be decoded from it;
    // fields that a report does not contain are simply left out (semi-structured).
    return {
      station: m.station,
      name: airport?.name ?? m.name,
      observedAt: new Date(m.observedAt),
      raw: decoded.raw,
      ...(decoded.wind && { wind: { directionDeg: decoded.wind.directionDeg, speedKt: decoded.wind.speedKt, gustKt: decoded.wind.gustKt } }),
      ...(decoded.visibility && { visibilityM: decoded.visibility.meters, cavok: decoded.visibility.cavok }),
      ...(decoded.weather.length > 0 && { presentWeather: decoded.weather.map((w) => w.raw) }),
      ...(decoded.clouds && { clouds: decoded.clouds.layers }),
      ...(decoded.temperature && { temperatureC: decoded.temperature.temperatureC, dewPointC: decoded.temperature.dewPointC }),
      ...(decoded.qnh && { qnhHpa: decoded.qnh.hpa }),
      source: "aviationweather.gov",
      ingestedAt: now,
    };
  });
  if (documents.length) await weather.insertMany(documents);
}

async function main() {
  const reset = process.argv.includes("--reset");
  const fir = await connect("FIR_DB_ADMIN_URL");
  const inbound = await connect("INBOUND_DB_ADMIN_URL");
  try {
    const { rows } = await fir.query<{ count: string }>("SELECT count(*) FROM users");
    if (Number(rows[0].count) > 0 && !reset) {
      console.log("Databases already contain data – skipping seed (use npm run db:reset to start over).");
      return;
    }
    if (reset) {
      // TRUNCATE (not DELETE) so the append-only trigger on flight_events does
      // not fire: only the database owner can do this, the app accounts cannot.
      await fir.query("TRUNCATE flight_events, login_audit, flights, users");
      await inbound.query("TRUNCATE outbox, inbound_flights");
      await weatherDb().collection("weather").deleteMany({});
      console.log("Emptied all databases.");
    }

    const meta = await readJson<{ fetchedAt: string }>("meta.json");
    const { fir: firFlights, inbound: inboundFlights } = classifySnapshot(await readJson<SnapshotFlight[]>("flights.json"));
    const metars = await readJson<SnapshotMetar[]>("metars.json");
    const now = new Date();

    await seedFir(fir, firFlights, now);
    await seedInbound(inbound, inboundFlights, now);
    await seedWeather(metars, now);
    console.log(
      `Seeded snapshot from ${meta.fetchedAt}: ${USERS.length} users, ${firFlights.length} flights in FIR, ` +
        `${inboundFlights.length} inbound, ${metars.length} METARs.`,
    );
  } finally {
    await fir.end();
    await inbound.end();
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeAllConnections);
