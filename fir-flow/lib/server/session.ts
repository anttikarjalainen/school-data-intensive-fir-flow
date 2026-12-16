/**
 * Mock sign-in sessions (project work part 1, chapters 2.2.1 and 4.2).
 *
 * The real design uses Microsoft Entra ID. In this implementation the user
 * picks a demo account, and the server issues a signed session cookie:
 *
 *   - HttpOnly, so JavaScript in the browser cannot read it;
 *   - signed with SESSION_SECRET (HS256), so it cannot be forged or edited;
 *   - short-lived: it expires after 30 minutes of inactivity, and the proxy
 *     renews it while the user is active, up to 12 hours after sign-in.
 *
 * Kept free of `server-only` because proxy.ts imports it as well. It never
 * reaches the browser: only server code imports it.
 */
import { SignJWT, jwtVerify } from "jose";
import type { SessionUser } from "../shared/types";

export const SESSION_COOKIE = "firflow_session";
export const IDLE_TIMEOUT_SECONDS = 30 * 60;
const MAX_SESSION_SECONDS = 12 * 60 * 60;
/** The proxy re-issues the cookie when it is older than this. */
export const RENEW_AFTER_SECONDS = 60;

function secretKey(): Uint8Array {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("Environment variable SESSION_SECRET is not set (see .env.example)");
  return new TextEncoder().encode(secret);
}

export type SessionClaims = SessionUser & { signedInAt: number; issuedAt: number };

export async function createSessionToken(user: SessionUser, signedInAt = Math.floor(Date.now() / 1000)) {
  return new SignJWT({ name: user.displayName, role: user.role, signedInAt })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.userId)
    .setIssuedAt()
    .setExpirationTime(`${IDLE_TIMEOUT_SECONDS}s`)
    .sign(secretKey());
}

/** Returns the session, or null if the token is missing, forged or expired. */
export async function readSessionToken(token: string | undefined): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    const signedInAt = Number(payload.signedInAt);
    if (Date.now() / 1000 - signedInAt > MAX_SESSION_SECONDS) return null;
    if (payload.role !== "ATC" || !payload.sub) return null;
    return {
      userId: payload.sub,
      displayName: String(payload.name),
      role: "ATC",
      signedInAt,
      issuedAt: Number(payload.iat),
    };
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  // The demo runs on plain http://localhost. Set SECURE_COOKIES=true behind HTTPS
  // so the cookie is only ever sent over TLS (chapter 4.1).
  secure: process.env.SECURE_COOKIES === "true",
  path: "/",
  maxAge: IDLE_TIMEOUT_SECONDS,
};
