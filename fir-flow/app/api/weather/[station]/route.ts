/** GET /api/weather/{station} – latest METAR of an airport, raw and decoded. */
import { NextResponse } from "next/server";
import { HttpError, handle, requireController } from "@/lib/server/api";
import { getLatestReport } from "@/lib/server/services/weather";
import { ICAO_AIRPORT_PATTERN } from "@/lib/shared/aviation";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/weather/[station]">) => {
  await requireController();
  const { station } = await ctx.params;
  if (!ICAO_AIRPORT_PATTERN.test(station)) throw new HttpError(400, "Station must be an ICAO code, e.g. EFHK");
  const report = await getLatestReport(station);
  if (!report) throw new HttpError(404, `No weather report for ${station}`);
  return NextResponse.json(report);
});
