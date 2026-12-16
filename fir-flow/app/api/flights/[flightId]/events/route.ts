/** GET /api/flights/{flightId}/events – audit trail of one aircraft (FIR DB flight_events). */
import { NextResponse } from "next/server";
import { handle, requireController } from "@/lib/server/api";
import { listFlightEvents } from "@/lib/server/services/flight-events";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/flights/[flightId]/events">) => {
  await requireController();
  const { flightId } = await ctx.params;
  return NextResponse.json(await listFlightEvents(flightId));
});
