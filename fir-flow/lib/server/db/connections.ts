/**
 * Connections to the three databases of Fir Flow (project work part 1, ch. 3.1):
 *
 *   FIR DB      – PostgreSQL, aircraft inside the Finland FIR
 *   Inbound DB  – PostgreSQL, aircraft approaching the FIR
 *   Weather DB  – MongoDB, METAR observations
 *
 * The connection strings come from environment variables. The API and the
 * worker use different database accounts with different privileges, so each
 * process gets its own credentials in the same variables (see .env.example).
 *
 * Pools are cached on globalThis so that Next.js hot reload in development does
 * not open a new pool on every code change.
 */
import "server-only";
import { Pool } from "pg";
import { MongoClient } from "mongodb";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Environment variable ${name} is not set (see .env.example)`);
  return value;
}

type Cache = { pools: Map<string, Pool>; mongo?: MongoClient };
const globalCache = globalThis as { __firFlowDb?: Cache };
const cache: Cache = (globalCache.__firFlowDb ??= { pools: new Map() });

function pool(envName: string): Pool {
  let existing = cache.pools.get(envName);
  if (!existing) {
    existing = new Pool({ connectionString: requireEnv(envName), max: 10 });
    cache.pools.set(envName, existing);
  }
  return existing;
}

export const firDb = () => pool("FIR_DB_URL");
export const inboundDb = () => pool("INBOUND_DB_URL");

export function weatherDb() {
  cache.mongo ??= new MongoClient(requireEnv("WEATHER_DB_URL"));
  return cache.mongo.db();
}

/** Closes every connection; used by scripts so that Node can exit. */
export async function closeAllConnections() {
  await Promise.all([...cache.pools.values()].map((p) => p.end()));
  cache.pools.clear();
  await cache.mongo?.close();
  cache.mongo = undefined;
}
