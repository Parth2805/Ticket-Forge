# Step Log — TicketForge

A running record of the build. Each time a step is marked **Completed**, the notes
for that step are appended here: what was built, how it was verified, the key
ideas learned, and the files involved. One entry per step, in order.

---

## Step 0 — Foundations ✅

**What was built**
- Node.js + TypeScript + Express starter, no framework magic — every line is readable.
- `createApp()` factory in `src/app.ts`, separated from the `app.listen()` entry point in `src/server.ts` (so the app is importable/testable without binding a port).
- Routes: `GET /` (service info) and `GET /health`.
- Middleware: JSON body parsing + per-request logging.
- Consistent 404 JSON handler (uniform error shape).
- 12-factor config: reads `PORT` from the environment (default 3000) so the same code runs locally and on AWS/Azure.
- Tooling: `package.json` scripts (`dev`, `build`, `start`, `typecheck`), strict `tsconfig.json`, `.prettierrc`, `.env.example`, `.gitignore`, `README.md`.

**How it was verified**
- `npm install` with Node v26.14.0 / npm 11.21.3 — 0 vulnerabilities.
- `tsc` build (`npm run build`) — compiled with no errors.
- Started both the compiled server and `npm run dev` (tsx watch) in the background and hit the endpoints:
  - `GET /health` → **200** `{"status":"ok","service":"ticketforge-api","timestamp":"..."}`
  - `GET /` → **200** `{"name":"TicketForge API","version":"0.1.0","health":"/health"}`
  - `GET /nope` → **404** (correctly rejected)
- Request logger fired for each request (`GET /health`, `GET /`, `GET /nope`); no stderr errors.
- All background processes stopped and temp logs removed; no leftover listening ports.

**Key ideas**
1. **Node vs npm** — Node is the runtime that runs JavaScript; npm is the package manager and the runner for the `npm run ...` scripts defined in `package.json`.
2. **TypeScript** — JavaScript + types; compiles to JS and catches mistakes early. `tsx` runs `.ts` directly in dev; `tsx watch` auto-restarts on change.
3. **App vs server split** — `app.ts` defines the API (no port); `server.ts` starts it. This keeps the app testable without opening a real port (reused in the testing step).
4. **Middleware + consistent responses** — `app.use(...)` runs on every request (JSON parsing, logging); every route and the 404 return the same JSON shape. Consistency is a professional tell.
5. **12-factor / cloud-portable** — config via environment (`PORT`), not hardcoded, so one codebase runs locally and in the cloud.

**Files**
- `package.json`, `package-lock.json`, `tsconfig.json`, `.env.example`, `.prettierrc`, `.gitignore`, `README.md`
- `src/app.ts`, `src/server.ts`

---

## Step 1 — REST fundamentals ✅

**What was built**
- First real resource: **`GET /events`** (list) and **`GET /events/:id`** (single).
- New `src/modules/events/` module with a clean split:
  - `eventTypes.ts` — the shared `Event` model + `EventStatus` type (one definition everyone uses).
  - `eventRepository.ts` — an in-memory "database" exposing `listEvents()` / `getEventById()`. Routes never touch the data array directly.
  - `eventRoutes.ts` — the HTTP layer: an Express `Router` with input validation + status codes.
- `src/app.ts` now **mounts** the router: `app.use("/events", eventRoutes)`, and the `/` index lists `/events`.
- Query-param filtering (`?status=`) with validation, and path-param parsing (`:id`).

**How it was verified**
- `npm run build` (tsc) — no errors.
- Ran the compiled server and hit every endpoint:
  - `GET /events` → **200** `{data: [3 events], count: 3}`
  - `GET /events?status=on_sale` → **200** `{data: [1 event], count: 1}` (filtered)
  - `GET /events?status=bogus` → **400** `{error:{code:"INVALID_STATUS", ...}}`
  - `GET /events/1` → **200** `{data: {event id 1}}`
  - `GET /events/abc` → **400** `{error:{code:"INVALID_ID", ...}}`
  - `GET /events/999` → **404** `{error:{code:"EVENT_NOT_FOUND", ...}}`
  - `GET /health` → **200** (still works)
- Confirmed `Content-Type: application/json` on all responses; no server errors; no stray processes/ports after shutdown.

**Key ideas**
1. **REST = nouns + verbs.** Resources are nouns (`/events`); actions are HTTP verbs (`GET`, and later `POST`/`PUT`/`DELETE`). No verbs in the URL.
2. **Status codes carry meaning.** `200` ok · `201` created · `204` no content · `400` bad input · `404` not found — the code tells the client *what kind* of result it got.
3. **Consistent shapes.** Success → `{data, ...}`; error → `{error:{code, message}}`. Clients can rely on ONE structure everywhere.
4. **Query vs path params.** `?status=` filters/searches (optional); `:id` selects ONE resource (required).
5. **Layering: routes → repository → data.** The HTTP layer stays separate from the data layer, so in Step 2 we swap in-memory for Postgres without touching the routes.
6. **Router.** `express.Router()` groups a resource's routes and mounts them under a prefix — clean, scalable, and independently testable.

**Files**
- `src/modules/events/eventTypes.ts` (new)
- `src/modules/events/eventRepository.ts` (new)
- `src/modules/events/eventRoutes.ts` (new)
- `src/app.ts` (modified: import + mount + index)

---

## Step 2 — Live data (Prisma + Neon Postgres) ✅

**What was built**
- Added **Prisma** (`prisma` + `@prisma/client`, 5.22.0) and **`dotenv`** for runtime env loading.
- `prisma/schema.prisma` — the single source of truth. `Event` model: `id`, `title`, `description`, `venue`, `city`, `date`, `capacity`, `ticketsAvailable`, `price`, `currency` (default `USD`), `status` (default `"scheduled"`), mapped to the `events` table. `datasource` reads `env("DATABASE_URL")`. `status` stays a plain `String` so the authoritative list of valid values lives in app code (`eventTypes.ts`).
- Migration **`20261209210349_init`** created and applied to a live **Neon** Postgres.
- `src/lib/prisma.ts` — a shared **PrismaClient singleton** so the whole app uses one connection pool; loads `.env` via `import "dotenv/config"`.
- `src/modules/events/eventRepository.ts` — rewritten to be **async** and query Postgres through Prisma (`listEvents`, `getEventById`, optional `status` filter). The in-memory array is gone.
- `src/modules/events/eventRoutes.ts` — handlers now `await` the repository, with proper **400 / 404 / 500** responses.
- `prisma/seed.ts` — **idempotent** upsert of the 3 demo events; wired to `npm run db:seed` and `prisma.seed`.
- `package.json` — new scripts `db:generate`, `db:migrate`, `db:push`, `db:seed`; new dependencies.
- `.env.example` — documents `DATABASE_URL` (Neon/Supabase form). `.gitignore` — added `.env` (and `.neon`) so secrets stay out of git.

**How it was verified**
- `npm run db:migrate` — Prisma created `20261209210349_init` and applied it to live Neon (schema in place).
- `npm run db:seed` — upserted the 3 events; re-running it is safe (no duplicates).
- `npm run typecheck` — 0 errors.
- Live end-to-end against real Postgres:
  - `GET /health` → **200**
  - `GET /events` → **200** `{data: [3 events], count: 3}`
  - `GET /events/1` → **200** `{data: {...}}`
  - `GET /events/999` → **404** `{error:{code:"EVENT_NOT_FOUND", ...}}`
  - `GET /events/abc` → **400** `{error:{code:"INVALID_ID", ...}}`
  - Zero server errors; no stray processes/ports after shutdown.
- Confirmed `.env` / `.neon` are excluded from git; committed (11 files) & pushed to `main` (commit `b14f76b`); working tree clean.

**Key ideas**
1. **The repository boundary pays off.** Routes only ever call the repository — they don't know whether it's an array or a database. Swapping in-memory for Postgres meant changing the repository internals and just adding `await` in the routes. This is the payoff of Step 1's layering.
2. **Prisma = schema → SQL + typed client.** `schema.prisma` is the source of truth; `prisma migrate` turns it into SQL and applies it (recorded in `prisma/migrations/`); `prisma generate` builds a typed client so column/field mistakes are caught at compile time.
3. **Two ways Prisma sees the environment.** The **CLI** (`migrate`/`generate`/`seed`) auto-loads `.env`; the **runtime client** (the app, and the seed script) does NOT — so we add `import "dotenv/config"` wherever `PrismaClient` actually runs. Easy to forget; breaks with a blank `DATABASE_URL`.
4. **Managed Postgres (Neon), no Docker.** The database lives in the cloud; the app connects via `DATABASE_URL` (pooler endpoint). The secret stays in the git-ignored `.env` — never in code or git.
5. **Idempotent seeds.** Use `upsert` (not `create`) so re-running the seed updates rather than duplicates — you can seed any time, in any environment.
6. **Real status codes against a real DB.** `400` bad id · `404` not found · `500` unexpected — the error shape stays consistent with Step 1.

**Files**
- `prisma/schema.prisma` (new)
- `prisma/seed.ts` (new)
- `prisma/migrations/20261209210349_init/migration.sql` (new, generated)
- `prisma/migrations/migration_lock.toml` (new, generated)
- `src/lib/prisma.ts` (new)
- `src/modules/events/eventRepository.ts` (rewritten: async + Prisma)
- `src/modules/events/eventRoutes.ts` (modified: `await` + 400/404/500)
- `package.json` (scripts + deps), `.env.example` (updated), `.gitignore` (updated)

---

## Step 3 — Ticket reservation ✅

**What was built**
- New `src/modules/tickets/` module, mirroring the events module's layering:
  - `ticketTypes.ts` — the shared `Ticket` model (`id`, `eventId`, `buyerEmail`, `createdAt`).
  - `ticketRepository.ts` — the data layer. `reserveTicket(eventId, buyerEmail)` runs the whole reservation inside **one Prisma interactive transaction**: `SELECT ... FOR UPDATE` to lock the event row, confirm the event exists (→ `EventNotFoundError`), confirm seats remain (→ `SoldOutError`), then decrement `ticketsAvailable` and insert the `Ticket`.
  - `ticketRoutes.ts` — the HTTP layer. `POST /events/:id/tickets` validates `:id`, the optional body, and `buyerEmail`, and maps the domain errors to **201 / 400 / 404 / 409 / 500**.
- `prisma/schema.prisma` — added the `Ticket` model (`buyerEmail` nullable for anonymous reservations, `createdAt` defaulted, `eventId` indexed) and its `event` relation with `onDelete: Cascade`.
- Migration **`20261209212622_add_tickets`** — created and applied to live Neon.
- `src/app.ts` — mounts the tickets router (`app.use(ticketRoutes)`); the `/` index now advertises `reserveTicket`.
- **Test infrastructure + suite** (introduced here): `vitest` + `supertest`, `vitest.config.ts`, and `test/` (`helpers.ts` shared app + fixtures/cleanup; `app.test.ts`, `events.test.ts`, `tickets.test.ts`). `package.json` gains `test` / `test:watch`.

**How it was verified**
- `npm run typecheck` — 0 errors.
- `npm test` (Vitest, `pool: "forks"`) — **17/17 passing**, including:
  - `POST /events/:id/tickets` → 201 (with + without email), 404, 409, and 400 (bad id / bad email / non-object body).
  - **Concurrency / no-oversell regression:** 8 buyers race for 3 seats → exactly 3×201 and 5×409, `ticketsAvailable` ends at 0, and the ticket-row count equals the number of wins. This proves the `FOR UPDATE` row lock serializes reservations against real Postgres.
- Confirmed tests clean up after themselves (tracked fixture events + cascaded tickets deleted in `afterAll`); a DB check afterwards shows only the seed's 3 events remain.

**Key ideas**
1. **Read-then-write is the classic race.** Two requests can both read "1 left" and both take it. Fix: run the check and the write in ONE transaction while holding an exclusive row lock (`SELECT ... FOR UPDATE`), so concurrent reservations for the same event are serialized *inside the database* — the single source of truth.
2. **Optimistic locking is the alternative.** A guarded `updateMany({ where: { ticketsAvailable: { gt: 0 } } })` is simpler but needs a retry loop to produce the right status codes; the row lock gives us correct, immediate 404/409 with no retry. (Both are valid; the lock is cleaner here.)
3. **Domain errors, HTTP mapping.** The repository throws typed errors (`EventNotFoundError`, `SoldOutError`); the route turns them into 404/409. The data layer stays free of HTTP concerns.
4. **Concurrency only tests true against a real DB.** The lock lives in Postgres, so a mock can't prove it — these are deliberate integration tests.
5. **App vs server split pays off again.** Because `createApp()` never opens a port, Supertest can drive every route in-process.

**Files**
- `src/modules/tickets/ticketTypes.ts` (new)
- `src/modules/tickets/ticketRepository.ts` (new)
- `src/modules/tickets/ticketRoutes.ts` (new)
- `prisma/schema.prisma` (added `Ticket` model + relation)
- `prisma/migrations/20261209212622_add_tickets/migration.sql` (new, generated)
- `src/app.ts` (modified: mount tickets router + index entry)
- `test/helpers.ts`, `test/app.test.ts`, `test/events.test.ts`, `test/tickets.test.ts` (new)
- `vitest.config.ts` (new)
- `package.json` (test scripts + vitest/supertest devDeps), `package-lock.json`

---

## Step 4 — Ticket history ✅

**What was built**
- `GET /events/:id/tickets` — list every ticket reserved for an event, as a sub-resource of the event.
- `ticketRepository.listTicketsForEvent(eventId)` — checks the event exists (→ `EventNotFoundError`/404), then returns its tickets ordered `createdAt DESC` with `id DESC` as a tie-breaker (stable even when several are reserved in the same millisecond). No tickets → empty list, not an error.
- `ticketRoutes.ts` — the new GET route with the same validation (bad `:id` → 400) and error mapping (404 / 500) as the reservation route.
- `src/app.ts` — the `/` index now advertises `ticketHistory` alongside `reserveTicket`.
- Tests — four new cases in `test/tickets.test.ts` (list + newest-first order, empty list, 404, 400); the `/` index test also asserts the new `ticketHistory` key.

**How it was verified**
- `npm run typecheck` — 0 errors.
- `npm test` — **21/21 passing** (was 17). New:
  - `GET /events/:id/tickets` after two reservations → 200 `{ data: [2 tickets], count: 2 }`, newest first (verified via the returned ticket ids), correct `eventId`/`createdAt` shape.
  - Event with no tickets → 200 `{ data: [], count: 0 }`.
  - `GET /events/9999999/tickets` → 404 `EVENT_NOT_FOUND`; `GET /events/abc/tickets` → 400 `INVALID_ID`.
- Confirmed cleanup still works (reserved tickets cascade-delete with their fixture event in `afterAll`).

**Key ideas**
1. **Sub-resources read naturally.** `GET /events/:id/tickets` is the collection belonging to one event; the `:id` scopes it, and it reuses the same event-existence rule as the reservation route.
2. **Empty is a valid answer.** "No tickets yet" is a successful state (`200`, empty array) — distinct from "no such event" (`404`). Getting this right is what makes an API feel professional.
3. **Deterministic ordering.** `createdAt` alone is not enough (equal timestamps) — the `id` tie-breaker keeps the order stable and testable.
4. **Reuse the module.** A new endpoint is mostly one repository function + one route + tests, because the layering (routes → repository → Prisma) and the error conventions already exist.

**Files**
- `src/modules/tickets/ticketRepository.ts` (added `listTicketsForEvent`)
- `src/modules/tickets/ticketRoutes.ts` (added `GET /events/:id/tickets`)
- `src/app.ts` (index: added `ticketHistory`)
- `test/tickets.test.ts` (added ticket-history cases)
- `test/app.test.ts` (asserts the new index key)
