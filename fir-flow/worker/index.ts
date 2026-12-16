/**
 * Worker process: runs the outbox relay and the traffic simulator side by side.
 * Started with `npm run worker` (Docker: the `worker` service).
 *
 * The worker uses its own database account (firflow_worker) with different
 * privileges than the API (project work part 1, chapter 4.2). Without Docker
 * the credentials come from WORKER_FIR_DB_URL / WORKER_INBOUND_DB_URL in .env.
 */
import { closeAllConnections } from "../lib/server/db/connections";
import { publishPendingOutboxMessages } from "./outbox-relay";
import { advanceDomesticTraffic, advanceInboundTraffic } from "./traffic-simulator";

if (process.env.WORKER_FIR_DB_URL) process.env.FIR_DB_URL = process.env.WORKER_FIR_DB_URL;
if (process.env.WORKER_INBOUND_DB_URL) process.env.INBOUND_DB_URL = process.env.WORKER_INBOUND_DB_URL;

const RELAY_INTERVAL_MS = 500;
const SIMULATOR_INTERVAL_MS = 2000;
const MAX_SIMULATED_STEP_SECONDS = 10;

let running = true;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Repeats a task forever; an error is logged and the task is tried again next round. */
async function repeat(name: string, intervalMs: number, task: () => Promise<void>) {
  while (running) {
    try {
      await task();
    } catch (error) {
      console.error(`[${name}]`, (error as Error).message);
    }
    await sleep(intervalMs);
  }
}

async function main() {
  console.log("Worker started: outbox relay every 0.5 s, traffic simulator every 2 s");
  let lastTick = Date.now();

  await Promise.all([
    repeat("relay", RELAY_INTERVAL_MS, async () => {
      await publishPendingOutboxMessages();
    }),
    repeat("simulator", SIMULATOR_INTERVAL_MS, async () => {
      // Move by the real time that has passed, but never jump far (e.g. after a pause).
      const now = Date.now();
      const seconds = Math.min((now - lastTick) / 1000, MAX_SIMULATED_STEP_SECONDS);
      lastTick = now;
      await advanceDomesticTraffic(seconds);
      await advanceInboundTraffic(seconds);
    }),
  ]);
  await closeAllConnections();
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    console.log(`Received ${signal}, stopping worker…`);
    running = false;
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
