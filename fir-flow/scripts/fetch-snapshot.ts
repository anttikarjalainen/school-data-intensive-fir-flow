/**
 * Fetches ONE snapshot of real flight and weather data and saves it to
 * data/snapshot/. The application never calls these services at runtime: the
 * seed script loads the saved files into the databases instead. This keeps the
 * demo reproducible and independent of rate limits.
 *
 * Sources (all free, no API key):
 *   - adsb.fi open data – live aircraft positions (community ADS-B network,
 *                         good coverage in Finland)
 *   - OpenSky Network   – more aircraft positions, merged with adsb.fi
 *   - adsbdb.com       – origin / destination airport for a callsign
 *   - aviationweather.gov (NOAA) – METAR reports for Finnish airports
 *
 * Usage: npm run snapshot:fetch   (overwrites the existing snapshot)
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { FINNISH_AIRPORTS } from "../lib/shared/aviation";

const SNAPSHOT_DIR = path.join(process.cwd(), "data", "snapshot");

// Finland and the airspace around it from which aircraft can reach the FIR.
const AREA = { lamin: 55, lomin: 12, lamax: 71.5, lomax: 36 };

const OPENSKY_URL = `https://opensky-network.org/api/states/all?lamin=${AREA.lamin}&lomin=${AREA.lomin}&lamax=${AREA.lamax}&lomax=${AREA.lomax}`;
// adsb.fi answers "aircraft within 250 NM of a point", so we ask around several points.
const ADSBFI_POINTS: [lat: number, lon: number][] = [
  [62, 25], // central Finland
  [67.5, 25], // Lapland
  [59.5, 18.5], // Stockholm
  [57.5, 24], // Baltic states
  [60, 30.5], // St Petersburg
  [64.5, 17], // northern Sweden
];
const ADSBFI_URL = ([lat, lon]: [number, number]) => `https://opendata.adsb.fi/api/v2/lat/${lat}/lon/${lon}/dist/250`;
const ROUTE_URL = (callsign: string) => `https://api.adsbdb.com/v0/callsign/${callsign}`;
const METAR_URL = (stations: string[]) =>
  `https://aviationweather.gov/api/data/metar?ids=${stations.join(",")}&format=json`;

export type SnapshotAirport = {
  icao: string;
  name: string;
  municipality: string | null;
  latitude: number;
  longitude: number;
};

export type SnapshotFlight = {
  icao24: string;
  callsign: string;
  source: "adsb.fi" | "opensky";
  longitude: number;
  latitude: number;
  baroAltitudeM: number | null;
  velocityMs: number | null;
  trueTrackDeg: number | null;
  verticalRateMs: number | null;
  route: { origin: SnapshotAirport; destination: SnapshotAirport } | null;
};

export type SnapshotMetar = {
  station: string;
  name: string;
  raw: string;
  observedAt: string;
};

async function getJson<T>(url: string): Promise<T | null> {
  const response = await fetch(url, { headers: { "User-Agent": "fir-flow-course-project" } });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`${url} → HTTP ${response.status}`);
  return (await response.json()) as T;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** OpenSky returns each aircraft as an array; see the OpenSky REST API docs for the index order. */
type OpenSkyState = [
  string, string | null, string, number | null, number, number | null, number | null,
  number | null, boolean, number | null, number | null, number | null, unknown, number | null,
  string | null, boolean, number,
];

type Aircraft = Omit<SnapshotFlight, "route">;

async function fetchOpenSkyAircraft(): Promise<Aircraft[]> {
  const data = await getJson<{ time: number; states: OpenSkyState[] | null }>(OPENSKY_URL);
  return (data?.states ?? [])
    .filter((s) => !s[8] && s[5] !== null && s[6] !== null && s[1]?.trim())
    .map((s) => ({
      icao24: s[0],
      callsign: s[1]!.trim(),
      source: "opensky" as const,
      longitude: s[5]!,
      latitude: s[6]!,
      baroAltitudeM: s[7],
      velocityMs: s[9],
      trueTrackDeg: s[10],
      verticalRateMs: s[11],
    }));
}

type AdsbFiAircraft = {
  hex: string;
  flight?: string;
  lat?: number;
  lon?: number;
  alt_baro?: number | "ground";
  gs?: number;
  track?: number;
  baro_rate?: number;
};

async function fetchAdsbFiAircraft(): Promise<Aircraft[]> {
  const result: Aircraft[] = [];
  for (const point of ADSBFI_POINTS) {
    const data = await getJson<{ ac?: AdsbFiAircraft[]; aircraft?: AdsbFiAircraft[] }>(ADSBFI_URL(point));
    for (const a of data?.ac ?? data?.aircraft ?? []) {
      if (a.lat === undefined || a.lon === undefined || !a.flight?.trim() || a.alt_baro === "ground") continue;
      result.push({
        icao24: a.hex.replace("~", ""),
        callsign: a.flight.trim(),
        source: "adsb.fi",
        longitude: a.lon,
        latitude: a.lat,
        // adsb.fi uses aviation units; convert to the SI units OpenSky uses.
        baroAltitudeM: a.alt_baro === undefined ? null : a.alt_baro / 3.28084,
        velocityMs: a.gs === undefined ? null : a.gs / 1.943844,
        trueTrackDeg: a.track ?? null,
        verticalRateMs: a.baro_rate === undefined ? null : a.baro_rate / 196.8504,
      });
    }
    await sleep(1100); // adsb.fi allows one request per second
  }
  return result;
}

/** Same aircraft can appear in several sources and areas; keep the first. adsb.fi goes first. */
function mergeByAircraft(...lists: Aircraft[][]): Aircraft[] {
  const byId = new Map<string, Aircraft>();
  for (const a of lists.flat()) if (!byId.has(a.icao24)) byId.set(a.icao24, a);
  return [...byId.values()];
}

type AdsbdbAirport = { icao_code: string; name: string; municipality?: string; latitude: number; longitude: number };
type AdsbdbRoute = { response: { flightroute: { origin: AdsbdbAirport; destination: AdsbdbAirport } } };

async function fetchRoute(callsign: string): Promise<SnapshotFlight["route"]> {
  try {
    const data = await getJson<AdsbdbRoute>(ROUTE_URL(callsign));
    const route = data?.response?.flightroute;
    if (!route) return null;
    const toAirport = (a: AdsbdbAirport): SnapshotAirport => ({
      icao: a.icao_code,
      name: a.name,
      municipality: a.municipality ?? null,
      latitude: a.latitude,
      longitude: a.longitude,
    });
    return { origin: toAirport(route.origin), destination: toAirport(route.destination) };
  } catch (error) {
    console.warn(`  route lookup failed for ${callsign}: ${(error as Error).message}`);
    return null;
  }
}

type AviationWeatherMetar = { icaoId: string; name: string; rawOb: string; obsTime: number };

async function fetchMetars(): Promise<SnapshotMetar[]> {
  const stations = FINNISH_AIRPORTS.map((a) => a.icao);
  const data = (await getJson<AviationWeatherMetar[]>(METAR_URL(stations))) ?? [];
  return data.map((m) => ({
    station: m.icaoId,
    name: m.name,
    raw: m.rawOb.replace(/^(METAR|SPECI)\s+/, ""),
    observedAt: new Date(m.obsTime * 1000).toISOString(),
  }));
}

async function main() {
  const fetchedAt = new Date().toISOString();
  console.log(`Fetching snapshot at ${fetchedAt}`);

  const fromAdsbFi = await fetchAdsbFiAircraft();
  const fromOpenSky = await fetchOpenSkyAircraft();
  const aircraft = mergeByAircraft(fromAdsbFi, fromOpenSky);
  console.log(`  ${aircraft.length} airborne aircraft (adsb.fi ${fromAdsbFi.length}, OpenSky ${fromOpenSky.length}, merged)`);

  const flights: SnapshotFlight[] = [];
  for (const a of aircraft) {
    flights.push({ ...a, route: await fetchRoute(a.callsign) });
    await sleep(150); // be polite to the free API
  }
  console.log(`  ${flights.filter((f) => f.route).length} routes found from adsbdb`);

  const metars = await fetchMetars();
  console.log(`  ${metars.length} METAR reports from aviationweather.gov`);

  const meta = {
    fetchedAt,
    area: AREA,
    sources: {
      flights: "adsb.fi open data – https://adsb.fi and OpenSky Network – https://opensky-network.org",
      routes: "adsbdb – https://www.adsbdb.com",
      weather: "NOAA Aviation Weather Center – https://aviationweather.gov",
    },
  };

  await mkdir(SNAPSHOT_DIR, { recursive: true });
  const save = (name: string, value: unknown) =>
    writeFile(path.join(SNAPSHOT_DIR, name), JSON.stringify(value, null, 2) + "\n");
  await save("meta.json", meta);
  await save("flights.json", flights);
  await save("metars.json", metars);
  console.log(`Saved to ${SNAPSHOT_DIR}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
