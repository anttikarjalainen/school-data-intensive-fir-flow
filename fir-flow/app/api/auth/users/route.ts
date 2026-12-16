/**
 * GET /api/auth/users – demo accounts for the mock sign-in page.
 * Public on purpose: the user has to choose an account before signing in.
 */
import { NextResponse } from "next/server";
import { handle } from "@/lib/server/api";
import { listUsers } from "@/lib/server/services/users";

export const GET = handle(async () => NextResponse.json(await listUsers()));
