/**
 * Runs before every page and API request (Next.js 16 "proxy", formerly middleware).
 *
 *   - Signed-out users are sent to /login (pages) or get 401 (API).
 *   - Signed-in users are kept signed in while active: the session cookie is
 *     renewed, so it only expires after 30 minutes of inactivity.
 *
 * Route handlers still check the session and role themselves (lib/server/api.ts).
 */
import { NextResponse, type NextRequest } from "next/server";
import {
  RENEW_AFTER_SECONDS,
  SESSION_COOKIE,
  createSessionToken,
  readSessionToken,
  sessionCookieOptions,
} from "./lib/server/session";

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/users", "/api/auth/logout"];

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const session = await readSessionToken(request.cookies.get(SESSION_COOKIE)?.value);
  const isApi = pathname.startsWith("/api/");

  if (!session) {
    if (PUBLIC_PATHS.includes(pathname)) return NextResponse.next();
    if (isApi) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (pathname === "/" || pathname === "/login") {
    return NextResponse.redirect(new URL("/monitoring", request.url));
  }

  const response = NextResponse.next();
  if (Date.now() / 1000 - session.issuedAt > RENEW_AFTER_SECONDS) {
    response.cookies.set(SESSION_COOKIE, await createSessionToken(session, session.signedInAt), sessionCookieOptions);
  }
  return response;
}

export const config = {
  // Everything except Next.js build files and static assets.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|fonts/).*)"],
};
