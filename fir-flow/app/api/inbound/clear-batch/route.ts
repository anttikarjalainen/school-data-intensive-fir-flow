/**
 * POST /api/inbound/clear-batch  body: { flights: [{ flightId, version }] }
 * Grants clearance to several aircraft in one transaction (rows locked in flight_id order).
 */
import { NextResponse } from "next/server";
import { HttpError, handle, requireController } from "@/lib/server/api";
import { clearBatch } from "@/lib/server/services/decisions";

export const POST = handle(async (request: Request) => {
  const user = await requireController();
  const { flights } = (await request.json().catch(() => ({}))) as { flights?: { flightId: string; version: number }[] };
  const valid = Array.isArray(flights) && flights.every((f) => typeof f.flightId === "string" && Number.isInteger(f.version));
  if (!valid || flights.length === 0) throw new HttpError(400, "Body must contain `flights: [{ flightId, version }]`");

  const results = await clearBatch(flights, user);
  return NextResponse.json({
    cleared: results.filter((r) => r.ok).length,
    conflicts: results.flatMap((r) => (r.ok ? [] : [r.message])),
  });
});
