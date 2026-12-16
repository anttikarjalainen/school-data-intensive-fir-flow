/** POST /api/auth/login { userId } – mock sign-in: records the login and sets the session cookie. */
import { NextResponse } from "next/server";
import { HttpError, handle } from "@/lib/server/api";
import { SESSION_COOKIE, createSessionToken, sessionCookieOptions } from "@/lib/server/session";
import { recordSignIn } from "@/lib/server/services/users";

export const POST = handle(async (request: Request) => {
  const { userId } = (await request.json().catch(() => ({}))) as { userId?: unknown };
  if (typeof userId !== "string") throw new HttpError(400, "Body must contain `userId`");

  const user = await recordSignIn(userId);
  if (!user) throw new HttpError(401, "Unknown account");

  const response = NextResponse.json(user);
  response.cookies.set(SESSION_COOKIE, await createSessionToken(user), sessionCookieOptions);
  return response;
});
