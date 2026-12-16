# FIR Flow

Air traffic management for the Finland FIR (EFIN). Course project, part 2:
CT80A0000 Data-Intensive Systems, LUT University.

One screen shows three things:

- aircraft flying in Finnish airspace (map and list),
- aircraft that will enter Finnish airspace in the next 30 minutes,
- airport weather (METAR) with a plain-language explanation.

A controller can **grant clearance** to an incoming aircraft or put it **on hold**.

---

## Quick start

You only need **Git** and **Docker Desktop**. You do not need Node.js, PostgreSQL or MongoDB.

1. Install Docker Desktop and start it.
2. Open a terminal and download the project:

   ```bash
   git clone https://github.com/anttikarjalainen/school-data-intensive-fir-flow.git
   ```

3. Go to the app folder:

   ```bash
   cd school-data-intensive-fir-flow/fir-flow
   ```

4. Start everything:

   ```bash
   docker compose up --build
   ```

5. Wait until you see `Ready` in the output. The first start takes a few minutes.
6. Open http://localhost:3000 in your browser.
7. Click **Sign in** and choose a user.

That's it.

**Get the latest version later.** In the `fir-flow` folder, run:

```bash
git pull
```

```bash
docker compose up --build
```

### Everyday commands

Run these in the `fir-flow` folder.

**Stop everything.** Press `Ctrl+C` in the terminal where the app runs. Or run:

```bash
docker compose down
```

- `Ctrl+C` stops the containers. They stay on your computer, ready to start again.
- `docker compose down` stops the containers and removes them.
- Both keep your data. The aircraft are where you left them.

**Start again later.** This is faster, because nothing is built again:

```bash
docker compose up
```

- Use `docker compose up --build` instead if you changed the code.

**Reset the demo data.** All aircraft go back to the start:

```bash
docker compose run --rm setup npm run db:reset
```

- This empties the three databases and loads the data snapshot again.
- The app can keep running. The new data shows up after a few seconds.
- `--rm` removes the helper container when it is done.

**Delete all data and start from zero:**

```bash
docker compose down -v
```

- This removes the containers and the database volumes (`-v`), so all data is gone.
- The next `docker compose up` creates empty databases and loads the snapshot again.

**Does this touch my other Docker containers?** No. These commands only touch
the Fir Flow project: its containers, its network and its volumes. Their names all start
with `fir-flow`. Other containers, images and volumes on your computer stay as
they are. You can check with `docker ps -a` and `docker volume ls`.

---

## Demo walkthrough

A suggested order for a demo video. It takes about 5 minutes.

1. **Sign in.** Click **Sign in** and choose **J. Virtanen**.
2. **Flight Monitoring.** The map shows Finnish traffic (cyan) and incoming aircraft (yellow).
   The aircraft move. Click an aircraft on the map or in a list to see its details.
   Scroll to zoom and drag to move the map. The buttons on the map zoom, show all aircraft,
   or go back to Finland. Some incoming aircraft are still far away, e.g. south of Sweden.
3. **Incoming Flights.** Click **Incoming Flights** in the top bar.
   Choose a **Pending** aircraft and click **Hold**. The status changes to **Held**.
   Click **Map**. A red racetrack is drawn at the aircraft's entry point: the holding
   pattern it will fly. Zoom in to see it well (it is about 11 × 4 NM).
   The aircraft first flies to the entry point, then flies the pattern until it is cleared.
   An aircraft that reaches the border without any decision holds too (yellow pattern).
4. **Grant clearance.** Click **Grant clearance**. After a moment the aircraft appears
   in the **Finnish traffic** list. It has moved from the Inbound database to the FIR database.
5. **Audit log.** The **Audit log** under the buttons shows every decision, who made it and when.
6. **Two controllers at the same time.** Open a second browser window in private or incognito mode
   and sign in there as **A. Korhonen**. Open the same pending aircraft in both windows.
   Click **Hold** in one window and **Grant clearance** in the other.
   The second click is rejected with a message like
   *"SAS1706 was put on hold by J. Virtanen at 07:29:07 UTC."* No decision is lost.
7. **Override.** For a held or cleared aircraft, click **Override: return to pending**.
8. **Weather Information.** Choose an airport. You see the raw METAR, the explanation,
   and one tile for each part of the report.
9. **Reset** the data for the next take: `docker compose run --rm setup npm run db:reset`.

---

## Troubleshooting

| Problem | Solution |
| --- | --- |
| `Cannot connect to the Docker daemon` | Docker Desktop is not running. Start it and try again. |
| `port is already allocated` | Another program uses port 3000. Stop it, or change the left-hand port in `docker-compose.yml` (for example `"3001:3000"`) and open http://localhost:3001. |
| `bind: An attempt was made to access a socket in a way forbidden by its access permissions` | Windows has reserved that port. Change the left-hand port as above. |
| The page says *Connection lost* | The app container stopped. Look at the logs: `docker compose logs app` |
| Aircraft do not move | The worker stopped. Look at the logs: `docker compose logs worker` |
| All aircraft have landed or left | This is normal after a while. Reset the demo data (see above). |
| Something is broken | Start from zero: `docker compose down -v` and then `docker compose up --build` |

---

## Run without Docker

Use this if you want to run the app against your own PostgreSQL and MongoDB.

You need Node.js 24 or newer, PostgreSQL 15 or newer, and MongoDB 7 or newer
running as a replica set.

1. Install the packages:

   ```bash
   npm install
   ```

2. Copy the example settings:

   ```bash
   cp .env.example .env
   ```

3. Edit `.env`. Set the addresses, users and passwords of your own databases.
   The `*_ADMIN_URL` users must be allowed to create databases and roles.
4. Create the tables and load the data:

   ```bash
   npm run db:setup
   ```

5. Start the web app:

   ```bash
   npm run dev
   ```

6. Start the worker in a second terminal:

   ```bash
   npm run worker
   ```

7. Open http://localhost:3000.

Tip: you can also start only the databases with Docker and run the app with Node.
The extra file opens the database ports 5433, 5434 and 27018 on your computer.
The default `.env.example` values match these ports.

```bash
docker compose -f docker-compose.yml -f docker-compose.db-ports.yml up fir-db inbound-db weather-db
```

### Useful commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the web app in development mode |
| `npm run worker` | Starts the outbox relay and the traffic simulator |
| `npm run db:setup` | Creates the tables and loads the data (if the databases are empty) |
| `npm run db:reset` | Empties the databases and loads the data again |
| `npm test` | Runs the unit tests |
| `npm run lint` | Checks the code style |
| `npm run snapshot:fetch` | Fetches new real flight and weather data (overwrites `data/snapshot/`) |

---

## Architecture

The design is in the part 1 report. The numbers in brackets point to its chapters.

```
 Browser (React, Next.js pages)
    │  HTTP only – the browser never connects to a database
    ▼
 Next.js API (app/api/*, lib/server/*)              Worker (worker/*)
    │            │              │                     │           │
    ▼            ▼              ▼                     ▼           ▼
 FIR DB      Inbound DB     Weather DB            outbox relay  traffic simulator
 PostgreSQL  PostgreSQL     MongoDB
 aircraft    aircraft       METAR reports
 inside FIR  approaching
```

| Part | Where in the code | Report |
| --- | --- | --- |
| Three databases, the API routes requests | `lib/server/db/connections.ts`, `app/api/` | 3.1 |
| Data model (tables and constraints) | `db/fir/001_schema.sql`, `db/inbound/001_schema.sql` | 3.2, 4.1 |
| Horizontal fragmentation: inside FIR vs. inbound | `scripts/lib/classify-snapshot.ts` | 3.3 |
| Status state machine, enforced by a trigger | `db/inbound/001_schema.sql` | 4.3, table 4 |
| Append-only audit log | `db/fir/001_schema.sql` (`flight_events`) | 4.1 |
| Least privilege database accounts | `GRANT` statements in the SQL files | 4.2 |
| Optimistic concurrency control (`version`) | `lib/server/services/decisions.ts` | 4.3 |
| Transactional outbox, Inbound DB → FIR DB | `lib/server/services/decisions.ts`, `worker/outbox-relay.ts` | 4.3 |
| Deadlock prevention and retry | `lib/server/db/transaction.ts`, `clearBatch()` | 4.3 |
| Sign-in, sessions, role check on every request | `lib/server/session.ts`, `lib/server/api.ts`, `proxy.ts` | 4.2 |
| METAR decoding | `lib/shared/metar.ts` | 2.2.4, 5 |

### How a clearance moves between databases

1. The controller clicks **Grant clearance**. The browser sends the aircraft's `version`.
2. The API updates the aircraft in the **Inbound DB**, but only if the `version` is unchanged.
   In the **same transaction** it writes a message to the `outbox` table.
3. The **worker** reads the message and adds the aircraft to the **FIR DB**,
   together with an audit event. Then it marks the message as delivered.
4. If the worker delivers a message twice, nothing changes the second time
   (`ON CONFLICT DO NOTHING`). No distributed transaction is needed.

### Folders

| Folder | Contents |
| --- | --- |
| `app/` | Pages (`login`, `monitoring`, `incoming`, `weather`) and API routes (`api/`) |
| `components/` | React components of the user interface |
| `lib/server/` | Server-only code: database connections, services, sessions |
| `lib/shared/` | Code used by both the browser and the server: geography, METAR, types |
| `worker/` | Background process: outbox relay and traffic simulator |
| `db/` | SQL files that create the PostgreSQL tables |
| `scripts/` | Database setup, data loading and data fetching |
| `data/snapshot/` | The saved real flight and weather data |
| `data/geo/` | Country outlines for the map (Natural Earth) |

---

## Data snapshot

The app does not fetch live data while it runs. Real data was fetched **once**
and saved in `data/snapshot/`. When the database is set up, the data is loaded
and the times are shifted so that the snapshot moment is "now".

- **Fetched:** 16 December 2026 at 08:20 UTC (see `data/snapshot/meta.json`).
  The date is also shown in the top bar of the app.
- **Contents:** 141 airborne aircraft, 122 of them with a known route, and 20 METAR reports.
  After setup there are 14 aircraft in Finnish airspace and 7 incoming aircraft.
- **Aircraft positions:** [adsb.fi](https://adsb.fi) open data and [OpenSky Network](https://opensky-network.org)
- **Routes (origin and destination):** [adsbdb](https://www.adsbdb.com)
- **Weather (METAR):** [NOAA Aviation Weather Center](https://aviationweather.gov)
- **Map outlines:** [Natural Earth](https://www.naturalearthdata.com) (public domain)

To get a new snapshot, run these in the `fir-flow` folder. You need Node.js and
`npm install` for the first command. Traffic is busiest on weekday afternoons.

```bash
npm run snapshot:fetch
```

```bash
docker compose up --build
```

```bash
docker compose run --rm setup npm run db:reset
```

Commit the files in `data/snapshot/` if others should get the same data.

The aircraft move with a simple simulation (dead reckoning). The FIR boundary and the
entry points (LAKUT, VEKIN, …) are simplified positions for the demo, not official data.

---

## Differences from part 1

| Part 1 plan | This implementation | Why |
| --- | --- | --- |
| React (Vite) frontend + Node.js / Express API | Next.js: pages + route handlers in one app | One app is simpler to run. The browser still only talks to the API, never to a database. |
| Microsoft Entra ID sign-in with MFA | Demo sign-in: choose a user from a list | No Entra tenant is needed for the demo. Session cookie, role check and login audit work as designed. |
| `Flight_Event.flight_id` is a foreign key to `Flight` | No foreign key | A hold is recorded for an aircraft that is still in the Inbound DB, so the flight is not in the FIR DB yet. |
| Streaming replication (PostgreSQL) and a 3-node MongoDB replica set | One node per database. MongoDB runs as a one-member replica set. | Easier to run on one computer. Replication can be added later without code changes. |
| Live data from external providers | One saved snapshot of real data | The demo is repeatable and does not depend on free APIs being available. |
| Sessions expire after inactivity | 30 minutes of inactivity, at most 12 hours | Values chosen for the demo. |
