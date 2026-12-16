/** GET /api/traffic – aircraft in the FIR (FIR DB) and approaching it (Inbound DB), combined. */
import { NextResponse } from "next/server";
import { handle, requireController } from "@/lib/server/api";
import { getTrafficPicture } from "@/lib/server/services/traffic";

export const GET = handle(async () => {
  await requireController();
  return NextResponse.json(await getTrafficPicture());
});
