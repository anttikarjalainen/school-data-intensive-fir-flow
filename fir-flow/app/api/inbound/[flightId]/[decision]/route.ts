/**
 * POST /api/inbound/{flightId}/{clear|hold|override}  body: { version }
 *
 *   200 – decision saved, returns the updated flight
 *   409 – someone changed the aircraft first; returns who, when and the new state
 */
import { NextResponse } from "next/server";
import { HttpError, handle, readVersion, requireController } from "@/lib/server/api";
import { decide } from "@/lib/server/services/decisions";
import type { Decision } from "@/lib/shared/types";

const DECISIONS: Decision[] = ["clear", "hold", "override"];

export const POST = handle(
  async (request: Request, ctx: RouteContext<"/api/inbound/[flightId]/[decision]">) => {
    const user = await requireController();
    const { flightId, decision } = await ctx.params;
    if (!DECISIONS.includes(decision as Decision)) throw new HttpError(404, `Unknown decision ${decision}`);

    const result = await decide(decision as Decision, flightId, await readVersion(request), user);
    if (!result.ok) return NextResponse.json({ error: result.message, conflict: result.conflict }, { status: 409 });
    return NextResponse.json(result.flight);
  },
);
