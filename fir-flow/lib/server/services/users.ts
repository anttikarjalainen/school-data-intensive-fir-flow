/**
 * Users and sign-in bookkeeping in the FIR DB (project work part 1, ch. 4.2):
 * the users table stores only basic profile data (no passwords), and every
 * sign-in is recorded with the user and time.
 */
import "server-only";
import { firDb } from "../db/connections";
import type { SessionUser } from "../../shared/types";

export async function listUsers(): Promise<SessionUser[]> {
  const { rows } = await firDb().query<{ user_id: string; display_name: string; role: "ATC" }>(
    "SELECT user_id, display_name, role FROM users ORDER BY display_name",
  );
  return rows.map((r) => ({ userId: r.user_id, displayName: r.display_name, role: r.role }));
}

/** Records a sign-in and returns the user, or null if the account does not exist. */
export async function recordSignIn(userId: string): Promise<SessionUser | null> {
  const { rows } = await firDb().query<{ user_id: string; display_name: string; role: "ATC" }>(
    "UPDATE users SET last_login = now() WHERE user_id = $1 RETURNING user_id, display_name, role",
    [userId],
  );
  if (rows.length === 0) return null;
  await firDb().query("INSERT INTO login_audit (user_id) VALUES ($1)", [userId]);
  return { userId: rows[0].user_id, displayName: rows[0].display_name, role: rows[0].role };
}
