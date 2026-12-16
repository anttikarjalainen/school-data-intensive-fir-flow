/**
 * Geographic helpers shared by the browser, the API, the worker and the scripts.
 *
 * Everything here is pure math on [longitude, latitude] pairs, so it is safe to
 * import from client components as well as from server code.
 */

export type LonLat = [lon: number, lat: number];

const EARTH_RADIUS_NM = 3440.065;
const toRad = (deg: number) => (deg * Math.PI) / 180;
const toDeg = (rad: number) => (rad * 180) / Math.PI;

/** Great-circle distance between two points in nautical miles. */
export function distanceNm([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number {
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_NM * Math.asin(Math.sqrt(a));
}

/** Initial true bearing (0–360°) from one point towards another. */
export function bearingDeg([lon1, lat1]: LonLat, [lon2, lat2]: LonLat): number {
  const y = Math.sin(toRad(lon2 - lon1)) * Math.cos(toRad(lat2));
  const x =
    Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) -
    Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(toRad(lon2 - lon1));
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Dead reckoning: where an aircraft will be after flying `distance` nautical
 * miles on a constant true heading.
 */
export function movePoint([lon, lat]: LonLat, headingDeg: number, distance: number): LonLat {
  const angular = distance / EARTH_RADIUS_NM;
  const heading = toRad(headingDeg);
  const lat1 = toRad(lat);
  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(heading),
  );
  const lon2 =
    toRad(lon) +
    Math.atan2(
      Math.sin(heading) * Math.sin(angular) * Math.cos(lat1),
      Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
    );
  return [toDeg(lon2), toDeg(lat2)];
}

/** Ray-casting point-in-polygon test. The polygon is a closed or open ring. */
export function isInsidePolygon([x, y]: LonLat, ring: LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const crosses = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
    if (crosses) inside = !inside;
  }
  return inside;
}

/**
 * Approximate lateral boundary of the Finland FIR (ICAO: EFIN).
 *
 * The land part follows the national borders with Sweden, Norway and Russia;
 * the sea part follows the approximate median lines of the Gulf of Bothnia,
 * the Åland Sea and the Gulf of Finland. It is precise enough for a demo map
 * and for deciding whether an aircraft is inside or outside Finnish airspace,
 * but it is NOT an official aeronautical boundary.
 */
export const EFIN_FIR_BOUNDARY: LonLat[] = [
  [24.15, 65.82], // Tornio – start of the Swedish land border
  [23.65, 66.45],
  [23.85, 67.1],
  [23.45, 67.9],
  [22.4, 68.45],
  [21.1, 68.95],
  [20.55, 69.06], // Treriksröset – Sweden / Norway / Finland
  [21.3, 69.3],
  [22.4, 68.72],
  [23.7, 68.72],
  [24.9, 68.58],
  [25.75, 68.99],
  [26.0, 69.7],
  [27.0, 69.92],
  [28.05, 70.08],
  [29.35, 69.68],
  [28.93, 69.05], // Treriksrøysa – Norway / Russia / Finland
  [28.4, 68.5],
  [28.7, 68.05],
  [30.0, 67.7],
  [29.1, 66.9],
  [30.1, 65.7],
  [29.7, 65.2],
  [29.65, 64.2],
  [30.55, 63.8],
  [31.25, 63.2],
  [31.6, 62.9],
  [31.0, 62.35],
  [30.0, 61.75],
  [29.3, 61.3],
  [28.0, 60.6],
  [27.8, 60.45], // Russian border reaches the Gulf of Finland
  [27.4, 60.15],
  [26.0, 59.95],
  [24.6, 59.8],
  [23.0, 59.55],
  [21.5, 59.4],
  [20.4, 59.55],
  [19.15, 59.85],
  [19.15, 60.4],
  [19.55, 60.75],
  [20.05, 61.1],
  [20.05, 62.0],
  [20.6, 62.95],
  [21.1, 63.55], // Kvarken
  [22.3, 64.3],
  [22.75, 65.0],
  [23.6, 65.65],
];

export function isInsideFinlandFir(point: LonLat): boolean {
  return isInsidePolygon(point, EFIN_FIR_BOUNDARY);
}

/** Area shown on the monitoring map: Finland plus the immediate perimeter. */
export const MAP_BOUNDS = { minLon: 15.5, maxLon: 33.5, minLat: 58.3, maxLat: 70.4 } as const;

/**
 * The whole area the map can show when zoomed out: the same box the country
 * outlines are clipped to (scripts/build-basemap.ts). Inbound aircraft can be
 * far outside MAP_BOUNDS, e.g. over the Baltic Sea south of Sweden.
 */
export const MAP_WORLD = { minLon: 8, maxLon: 40, minLat: 53, maxLat: 72.5 } as const;

/**
 * Projects [lon, lat] to SVG coordinates. An equirectangular projection with
 * longitude scaled by cos(mid-latitude) keeps Finland's shape recognisable
 * without a map library.
 *
 * MAP_BOUNDS is `width` units wide; (0, 0) is the top-left corner of MAP_WORLD.
 * `home` is the MAP_BOUNDS rectangle in these coordinates (the default view).
 */
export function createProjection(width: number) {
  const { minLon, maxLon, minLat, maxLat } = MAP_BOUNDS;
  const midLat = toRad((minLat + maxLat) / 2);
  const scale = width / ((maxLon - minLon) * Math.cos(midLat));
  const project = ([lon, lat]: LonLat): [number, number] => [
    (lon - MAP_WORLD.minLon) * Math.cos(midLat) * scale,
    (MAP_WORLD.maxLat - lat) * scale,
  ];
  const [homeX, homeY] = project([minLon, maxLat]);
  const [worldWidth, worldHeight] = project([MAP_WORLD.maxLon, MAP_WORLD.minLat]);
  return {
    project,
    home: { x: homeX, y: homeY, w: width, h: (maxLat - minLat) * scale },
    world: { x: 0, y: 0, w: worldWidth, h: worldHeight },
  };
}
