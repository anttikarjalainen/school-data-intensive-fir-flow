/**
 * Runs a function inside one local PostgreSQL transaction, with the deadlock
 * handling described in project work part 1, chapter 4.3:
 *
 *   - interactive operations use a short lock timeout, so the user gets a quick
 *     answer instead of waiting behind another transaction;
 *   - if PostgreSQL aborts the transaction because of a deadlock or the lock
 *     timeout, it is retried up to three times after a short random delay, and
 *     only then is the error shown to the user.
 */
import "server-only";
import type { Pool, PoolClient } from "pg";

const RETRYABLE_ERRORS = new Set([
  "40P01", // deadlock_detected
  "55P03", // lock_not_available (lock_timeout)
  "40001", // serialization_failure
]);
const MAX_RETRIES = 3;

const randomDelay = () => new Promise((resolve) => setTimeout(resolve, 50 + Math.random() * 150));

export async function withTransaction<T>(
  db: Pool,
  work: (client: PoolClient) => Promise<T>,
  { lockTimeout = "2s" }: { lockTimeout?: string } = {},
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const client = await db.connect();
    try {
      await client.query("BEGIN");
      await client.query(`SET LOCAL lock_timeout = '${lockTimeout}'`);
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      const code = (error as { code?: string }).code;
      if (code && RETRYABLE_ERRORS.has(code) && attempt < MAX_RETRIES) {
        await randomDelay();
        continue;
      }
      throw error;
    } finally {
      client.release();
    }
  }
}
