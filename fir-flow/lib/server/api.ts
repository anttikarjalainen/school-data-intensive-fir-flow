/**
 * Helpers shared by every route handler in app/api/.
 *
 * `requireController()` implements "the API checks the user's role with every
 * request" (project work part 1, chapter 4.2). The proxy already redirects
 * signed-out users, but each handler checks again: the API must stay safe even
 * if the proxy configuration changes.
 */
import "server-only";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, readSessionToken } from "./session";
import type { SessionUser } from "../shared/types";

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export async function requireController(): Promise<SessionUser> {
  const session = await readSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session) throw new HttpError(401, "Not signed in");
  if (session.role !== "ATC") throw new HttpError(403, "Only air traffic controllers may use this API");
  return { userId: session.userId, displayName: session.displayName, role: session.role };
}

/** Wraps a handler so that thrown HttpErrors become JSON error responses. */
export function handle<Args extends unknown[]>(fn: (...args: Args) => Promise<Response>) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (error) {
      if (error instanceof HttpError) {
        return NextResponse.json({ error: error.message, ...error.body }, { status: error.status });
      }
      console.error(error);
      return NextResponse.json({ error: "Internal server error" }, { status: 500 });
    }
  };
}

/** Reads and validates the `version` the controller saw when making a decision. */
export async function readVersion(request: Request): Promise<number> {
  const body = (await request.json().catch(() => ({}))) as { version?: unknown };
  if (!Number.isInteger(body.version)) throw new HttpError(400, "Body must contain the integer `version` you saw");
  return body.version as number;
}
