/** GET /api/weather – stations that have METAR reports in the Weather DB. */
import { NextResponse } from "next/server";
import { handle, requireController } from "@/lib/server/api";
import { listStations } from "@/lib/server/services/weather";

export const GET = handle(async () => {
  await requireController();
  return NextResponse.json(await listStations());
});
