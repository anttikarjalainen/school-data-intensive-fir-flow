/**
 * Creates (or updates) the database structure of all three databases.
 * Safe to run many times: every step checks what already exists.
 *
 * PostgreSQL (FIR DB and Inbound DB):
 *   1. creates the database if it does not exist (useful with your own install)
 *   2. creates the restricted accounts firflow_api and firflow_worker
 *   3. runs the SQL files in db/fir/ and db/inbound/ that have not run yet
 *
 * MongoDB (Weather DB):
 *   4. creates the weather collection with a schema validator and indexes
 *
 * Usage: npm run db:migrate   (also part of npm run db:setup)
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "pg";
import { closeAllConnections, weatherDb } from "../lib/server/db/connections";

const ACCOUNTS = {
  firflow_api: process.env.FIRFLOW_API_PASSWORD ?? "firflow_api",
  firflow_worker: process.env.FIRFLOW_WORKER_PASSWORD ?? "firflow_worker",
};

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Environment variable ${name} is not set (see .env.example)`);
  return value;
}

/** Connects as admin; creates the database first if it is missing. */
async function connectCreatingDatabase(adminUrl: string): Promise<Client> {
  const client = new Client({ connectionString: adminUrl });
  try {
    await client.connect();
    return client;
  } catch (error) {
    if ((error as { code?: string }).code !== "3D000") throw error; // 3D000 = database does not exist
    const url = new URL(adminUrl);
    const databaseName = url.pathname.slice(1);
    url.pathname = "/postgres";
    const maintenance = new Client({ connectionString: url.toString() });
    await maintenance.connect();
    await maintenance.query(`CREATE DATABASE "${databaseName}"`);
    await maintenance.end();
    console.log(`  created database ${databaseName}`);
    const retry = new Client({ connectionString: adminUrl });
    await retry.connect();
    return retry;
  }
}

async function ensureAccounts(client: Client, databaseName: string) {
  for (const [role, password] of Object.entries(ACCOUNTS)) {
    // Roles belong to the whole PostgreSQL server, so they may already exist
    // if both databases live on the same server.
    const { rowCount } = await client.query("SELECT 1 FROM pg_roles WHERE rolname = $1", [role]);
    const verb = rowCount ? "ALTER" : "CREATE";
    await client.query(`${verb} ROLE ${role} LOGIN PASSWORD ${client.escapeLiteral(password)}`);
    await client.query(`GRANT CONNECT ON DATABASE "${databaseName}" TO ${role}`);
    await client.query(`GRANT USAGE ON SCHEMA public TO ${role}`);
  }
}

async function migratePostgres(label: string, adminUrlEnv: string, folder: string) {
  console.log(`${label}:`);
  const adminUrl = requireEnv(adminUrlEnv);
  const client = await connectCreatingDatabase(adminUrl);
  try {
    await ensureAccounts(client, new URL(adminUrl).pathname.slice(1));
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      file_name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);

    const files = (await readdir(folder)).filter((f) => f.endsWith(".sql")).sort();
    for (const file of files) {
      const { rowCount } = await client.query("SELECT 1 FROM schema_migrations WHERE file_name = $1", [file]);
      if (rowCount) continue;
      const sql = await readFile(path.join(folder, file), "utf8");
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO schema_migrations (file_name) VALUES ($1)", [file]);
        await client.query("COMMIT");
        console.log(`  applied ${file}`);
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`${file}: ${(error as Error).message}`);
      }
    }
    console.log("  up to date");
  } finally {
    await client.end();
  }
}

/**
 * Weather observations are semi-structured documents (chapter 3.1). The
 * validator still rejects documents without the fields every report has
 * (chapter 4.1: observations are validated before they are stored).
 */
async function migrateWeather() {
  console.log("Weather DB:");
  const db = weatherDb();
  const validator = {
    $jsonSchema: {
      bsonType: "object",
      required: ["station", "observedAt", "raw", "ingestedAt"],
      properties: {
        station: { bsonType: "string", pattern: "^[A-Z]{4}$", description: "ICAO airport code" },
        observedAt: { bsonType: "date" },
        raw: { bsonType: "string", minLength: 10 },
        ingestedAt: { bsonType: "date" },
      },
    },
  };
  const exists = await db.listCollections({ name: "weather" }).hasNext();
  if (exists) await db.command({ collMod: "weather", validator });
  else await db.createCollection("weather", { validator });

  const weather = db.collection("weather");
  await weather.createIndex({ station: 1, observedAt: -1 }, { name: "latest_by_station" });
  // Weather documents are archived (removed from the live DB) after 30 days (chapter 4.1).
  await weather.createIndex({ ingestedAt: 1 }, { name: "expire_after_30_days", expireAfterSeconds: 30 * 24 * 3600 });
  console.log("  up to date");
}

async function main() {
  await migratePostgres("FIR DB", "FIR_DB_ADMIN_URL", path.join(process.cwd(), "db", "fir"));
  await migratePostgres("Inbound DB", "INBOUND_DB_ADMIN_URL", path.join(process.cwd(), "db", "inbound"));
  await migrateWeather();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(closeAllConnections);
