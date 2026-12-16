/**
 * Builds data/geo/basemap.json: simplified country outlines for the map and for
 * finding which country an inbound aircraft is currently over.
 *
 * Source: Natural Earth 1:50m admin-0 countries (public domain).
 * Usage: npx tsx scripts/build-basemap.ts   (only needed if the file is missing)
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { LonLat } from "../lib/shared/geo";

const SOURCE_URL =
  "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson";
const COUNTRIES = ["Finland", "Sweden", "Norway", "Russia", "Estonia", "Latvia", "Lithuania", "Denmark", "Poland", "Belarus"];
const CLIP = { minLon: 8, maxLon: 40, minLat: 53, maxLat: 72.5 };

type Feature = {
  properties: { NAME: string };
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: number[][][] | number[][][][] };
};

/** Sutherland–Hodgman clipping of one ring against the rectangle CLIP. */
function clipRing(ring: LonLat[]): LonLat[] {
  const edges: [(p: LonLat) => boolean, (a: LonLat, b: LonLat) => LonLat][] = [
    [(p) => p[0] >= CLIP.minLon, (a, b) => interpolateAtLon(a, b, CLIP.minLon)],
    [(p) => p[0] <= CLIP.maxLon, (a, b) => interpolateAtLon(a, b, CLIP.maxLon)],
    [(p) => p[1] >= CLIP.minLat, (a, b) => interpolateAtLat(a, b, CLIP.minLat)],
    [(p) => p[1] <= CLIP.maxLat, (a, b) => interpolateAtLat(a, b, CLIP.maxLat)],
  ];
  let output = ring;
  for (const [inside, intersect] of edges) {
    const input = output;
    output = [];
    for (let i = 0; i < input.length; i++) {
      const current = input[i];
      const previous = input[(i + input.length - 1) % input.length];
      if (inside(current)) {
        if (!inside(previous)) output.push(intersect(previous, current));
        output.push(current);
      } else if (inside(previous)) {
        output.push(intersect(previous, current));
      }
    }
  }
  return output;
}

const interpolateAtLon = ([x1, y1]: LonLat, [x2, y2]: LonLat, x: number): LonLat => [x, y1 + ((y2 - y1) * (x - x1)) / (x2 - x1)];
const interpolateAtLat = ([x1, y1]: LonLat, [x2, y2]: LonLat, y: number): LonLat => [x1 + ((x2 - x1) * (y - y1)) / (y2 - y1), y];
const round = ([lon, lat]: LonLat): LonLat => [Math.round(lon * 100) / 100, Math.round(lat * 100) / 100];

async function main() {
  const response = await fetch(SOURCE_URL);
  const geojson = (await response.json()) as { features: Feature[] };

  const countries = geojson.features
    .filter((f) => COUNTRIES.includes(f.properties.NAME))
    .map((f) => {
      const polygons = f.geometry.type === "Polygon"
        ? [f.geometry.coordinates as number[][][]]
        : (f.geometry.coordinates as number[][][][]);
      const rings = polygons
        .map((polygon) => clipRing(polygon[0] as LonLat[]).map(round)) // outer ring only
        .filter((ring) => ring.length >= 4);
      return { name: f.properties.NAME, rings };
    })
    .filter((c) => c.rings.length > 0);

  const out = path.join(process.cwd(), "data", "geo", "basemap.json");
  await mkdir(path.dirname(out), { recursive: true });
  await writeFile(out, JSON.stringify({ source: "Natural Earth 1:50m (public domain)", countries }) + "\n");
  console.log(`Wrote ${countries.length} countries to ${out}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
