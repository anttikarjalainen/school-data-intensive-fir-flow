/** GET /api/me – the signed-in controller and the date of the data snapshot (shown in the top bar). */
import { NextResponse } from "next/server";
import { handle, requireController } from "@/lib/server/api";
import snapshot from "@/data/snapshot/meta.json";
import type { SessionUser, SnapshotInfo } from "@/lib/shared/types";

export const GET = handle(async () => {
  const user = await requireController();
  const body: { user: SessionUser; snapshot: SnapshotInfo } = {
    user,
    snapshot: { fetchedAt: snapshot.fetchedAt, sources: snapshot.sources },
  };
  return NextResponse.json(body);
});
