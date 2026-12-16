/**
 * Country outlines around Finland (Natural Earth 1:50m, built by
 * scripts/build-basemap.ts). Used to draw the map and to tell which country an
 * inbound aircraft is currently flying over ("Now over" in the UI).
 */
import basemap from "../../data/geo/basemap.json";
import { type LonLat, isInsidePolygon } from "./geo";

export type Country = { name: string; rings: LonLat[][] };

export const COUNTRIES = basemap.countries as Country[];

/** Name of the country below the point, or the sea area if it is over water. */
export function countryAt(point: LonLat): string {
  const country = COUNTRIES.find((c) => c.rings.some((ring) => isInsidePolygon(point, ring)));
  if (country) return country.name;
  const [lon, lat] = point;
  if (lat > 60.5 && lon > 17 && lon < 25.5) return "Gulf of Bothnia";
  if (lat > 59 && lat <= 60.7 && lon >= 22 && lon < 30) return "Gulf of Finland";
  return "Baltic Sea";
}
