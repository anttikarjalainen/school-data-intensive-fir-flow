/**
 * Weather queries against the MongoDB Weather DB (project work part 1, ch. 3.1).
 * The raw METAR is decoded here so the browser gets ready-to-show values (FR5).
 */
import "server-only";
import { weatherDb } from "../db/connections";
import { decodeMetar } from "../../shared/metar";
import type { WeatherReport, WeatherStation } from "../../shared/types";

type WeatherDocument = { station: string; name: string; observedAt: Date; raw: string; source: string };

const collection = () => weatherDb().collection<WeatherDocument>("weather");

/** Every station with its latest observation time, Helsinki-Vantaa first. */
export async function listStations(): Promise<WeatherStation[]> {
  const rows = await collection()
    .aggregate<{ _id: string; name: string; observedAt: Date }>([
      { $sort: { station: 1, observedAt: -1 } },
      { $group: { _id: "$station", name: { $first: "$name" }, observedAt: { $first: "$observedAt" } } },
    ])
    .toArray();
  return rows
    .map((r): WeatherStation => ({ station: r._id, name: r.name, observedAt: r.observedAt.toISOString() }))
    .sort((a: WeatherStation, b: WeatherStation) => (a.station === "EFHK" ? -1 : b.station === "EFHK" ? 1 : a.name.localeCompare(b.name)));
}

export async function getLatestReport(station: string): Promise<WeatherReport | null> {
  const doc = await collection().findOne({ station }, { sort: { observedAt: -1 } });
  if (!doc) return null;
  return {
    station: doc.station,
    name: doc.name,
    observedAt: doc.observedAt.toISOString(),
    source: doc.source,
    decoded: decodeMetar(doc.raw),
  };
}
