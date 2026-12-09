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

---

## Step 5 — Auth + RBAC ✅

**What was built**
- New `src/modules/auth/` module, same layering as before:
  - `authTypes.ts` — `Role` (`ATTENDEE` / `ORGANIZER` / `ADMIN`), domain errors, and the typed Express request (`req.user`).
  - `authTokens.ts` — short-lived **JWT access tokens** (HS256, 15 min); opaque **refresh tokens** (384-bit, 7 days) of which only the **SHA-256 hash** is stored; single-use **rotation** with per-family revocation.
  - `authRepository.ts` — bcrypt password hashing, email uniqueness, refresh-token persistence (insert / retire / kill-family) in one place.
  - `authGuards.ts` — `requireAuth` (verify JWT → attach `req.user`) and `requireRole(...)` middleware.
  - `authRoutes.ts` — `POST /auth/register` (201, always ATTENDEE), `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` — all with the usual 400/401/409/500 mapping.
- New `src/modules/admin/adminRoutes.ts` — `GET /admin/users`, **ADMIN only** (403 for other roles); responses never include `passwordHash`.
- `prisma/schema.prisma` — `User` (unique email, `passwordHash`, `role`) + `RefreshToken` (`user` relation with cascade, `familyId`, `expiresAt`, unique `tokenHash`) models; `Ticket` gains a nullable `userId` so reservations are attributed to the logged-in user.
- Migration **`20261209223857_add_auth`** — created and applied.
- `ticketRoutes.ts` — `POST /events/:id/tickets` now **requires a session** (401 `UNAUTHORIZED` without a valid token) and stamps the ticket with the logged-in user id.
- `src/app.ts` — mounts `/auth` and `/admin`; the `/` index lists `auth` + `adminUsers`.
- `prisma/seed.ts` — also upserts three demo accounts: `attendee@` / `organizer@` / `admin@ticketforge.dev` (passwords `<role>123`).
- Config — `JWT_SECRET` required in production, loud dev fallback; `.env.example` documents it.
- Tests — `test/auth.test.ts` (20 cases) plus new helpers in `test/helpers.ts` (`createUser`, `loginAs`, `authedUser`, `bearer`); every reservation test in `tickets.test.ts` now sends `Authorization: Bearer …`.

**How it was verified**
- `npm run typecheck` — 0 errors.
- `npm test` — **42/42 passing** (was 21), including:
  - register 201 / 409 `EMAIL_TAKEN` / 400 `WEAK_PASSWORD` / 400 `INVALID_EMAIL`; login 200 and 401 with an **identical** `INVALID_CREDENTIALS` body for unknown-email vs wrong-password (no user enumeration); `me` 200 with the token, 401 for missing or garbage tokens.
  - refresh **rotation**: using a token returns a NEW pair and retires the old one; **replaying** a rotated token is rejected AND revokes the whole family (even the newest token); nonsense tokens → 401.
  - logout: revokes the refresh token (later refresh → 401) and is idempotent (second call still 200).
  - RBAC: `GET /admin/users` → 200 user list for ADMIN (no `passwordHash` anywhere), 403 `FORBIDDEN` for ATTENDEE, 401 with no token.
  - reservation: 401 without a token; 201 with one; the no-oversell race test still yields exactly 3×201 / 5×409 with the winning rows attributed to the logged-in user.
- One test-infrastructure bug found and fixed during the run: a blanket `@example.com` delete in `resetFixtures` raced with other test files (vitest forks share the same database) and wiped users mid-suite — cleanup is now scoped to the per-process tracked list only.

**Key ideas**
1. **Access vs refresh tokens.** The access token is a short-lived JWT verified with pure crypto — no database hit per request. The refresh token is a long-lived opaque value of which only the hash is stored — a DB breach yields no usable tokens.

---

## Step 7 — API docs (OpenAPI 3 + Swagger UI) ✅

**What was built**
- `src/docs/openapi.ts` — a **hand-written OpenAPI 3.0.3 spec** as a plain typed TypeScript object (`export const openApiSpec`), with no decorators or reflection:
  - all **13 paths / 14 operations** — `/`, `/health`, events ×2, tickets ×2 (reserve + history), auth ×5, `GET /admin/users`, and both report routes;
  - **8 shared schemas** referenced by `$ref`: `Error`, `Event`, `Ticket`, `User`, `Session`, `ReserveResult`, `ReportEvent`, `Report`;
  - a `bearerAuth` security scheme (`http`/`bearer`/JWT) applied per operation — public endpoints have no security, protected ones do;
  - query params (`?status`, `?from`, `?to` with their 400 error bodies), request/response examples, and tags grouped by feature.
- `swagger-ui-express` added as the **only** new runtime dependency (it just renders the spec; nothing else touches the API code).
- `src/app.ts` — `GET /openapi.json` serves the raw spec; `swaggerUi.serve` + `swaggerUi.setup` mount Swagger UI at `/docs`; the `/` index gains a `docs` block pointing at both.
- Tests — 4 new cases in `test/app.test.ts`: the spec's structural completeness (all 13 paths, the key schemas, the bearer scheme), `/docs/` returning Swagger UI HTML, **identity** (the served JSON deep-equals the exported `openApiSpec` object), plus the pre-existing 404 contract still holding.

**How it was verified**
- `npm run typecheck` — 0 errors.
- `npm test` (Vitest, `pool: "forks"`) — **53/53 passing** (was 50), all four new docs cases green.
- Live smoke test: booted the server and hit the endpoints —
  - `GET /docs` → **301** → `/docs/` → **200 `text/html`** containing `swagger-ui`;
  - `GET /openapi.json` → **200** `openapi: 3.0.3`, `info.title: "TicketForge API"`, all top-level sections present.

**Key ideas**
1. **A spec is a promise, and tests enforce it.** The OpenAPI document claims "this is what the API looks like"; the new tests make that checkable — if a route is removed or a response shape drifts, the structural test (or the deep-equal identity test) fails. Docs that can't rot *relative to the code* are better than no docs.
2. **Hand-written over generated.** Decorator libraries scrape types at runtime; a plain object is reviewable, dependency-free, and fits this project's small explicit surface. The trade-off is manual upkeep — but the API here is intentionally small and stable.
3. **Two consumers, one source.** `/openapi.json` for machines (codegen, curl, tests); `/docs` (Swagger UI) for humans. Both serve the *same* exported object, so they can never disagree — proven by the deep-equal test.
4. **`swagger-ui-express` canonicalizes its mount path.** `GET /docs` is a 301 to `/docs/`; browsers follow it transparently, but an HTTP test client sees the redirect. The test asserts both hops (301 + `Location: /docs/`, then 200 HTML) instead of papering over it with auto-redirects.

**Files**
- `src/docs/openapi.ts` (new)
- `src/app.ts` (imports, `/openapi.json` route, Swagger UI mount, index `docs` block)
- `test/app.test.ts` (4 new docs tests)
- `package.json` / `package-lock.json` (`swagger-ui-express`, `@types/swagger-ui-express`)
- `README.md` (API docs section, project tree, roadmap Step 7 ✓)

2. **Rotation + family revocation.** Refresh tokens are single-use; a replayed (already retired) token is a theft signal, so the whole family dies. That's why the `familyId` column exists.
3. **RBAC = verify, then check.** Two separate guards: `requireAuth` answers "who are you?" (401 if no/invalid token); `requireRole` answers "may you?" (403 otherwise). Getting 401 vs 403 right is a professional tell.
4. **No user enumeration.** Unknown email and wrong password return the same 401 body — you can't probe which emails exist. (Constant-time comparison of a dummy hash is the hardening next step.)
5. **Parallel test processes share one DB.** Vitest runs files in separate forks against the same database, so test cleanup must be scoped to *this process's* fixtures — a domain-wide `deleteMany` is a time bomb.

**Files**
- `src/modules/auth/authTypes.ts`, `authTokens.ts`, `authRepository.ts`, `authGuards.ts`, `authRoutes.ts` (new)
- `src/modules/admin/adminRoutes.ts` (new)
- `prisma/schema.prisma` (added `User`, `RefreshToken`; `Ticket.userId`)
- `prisma/migrations/20261209223857_add_auth/migration.sql` (new, generated)
- `prisma/seed.ts` (added demo accounts)
- `src/modules/tickets/ticketRoutes.ts` (auth guard + user attribution)
- `src/app.ts` (mount `/auth` + `/admin`, index entries)
- `test/helpers.ts` (auth helpers, tracked-user cleanup), `test/auth.test.ts` (new), `test/tickets.test.ts`, `test/app.test.ts` (updated)
- `README.md` (Step 5 section + roadmap), `.env.example`, `package.json` / `package-lock.json` (deps)

---

## Step 6 — Reports ✅

**What was built**
- New `src/modules/reports/` module, same layering as before:
  - `reportTypes.ts` — `ReportFilters` (`status` / `from` / `to` / `organizerId`), `EventReportRow`, `ReportTotals`, `EventReport`.
  - `reportRepository.ts` — `getEventsReport(filters)`: **one raw-SQL query** (via `prisma.$queryRaw` + `Prisma.sql` fragments) returning every row with its metrics, including **`cumulativeRevenue` = `SUM(revenue) OVER (ORDER BY e.date, e.id)`** — a Postgres window function for the running total. Totals (`events`, `capacity`, `ticketsSold`, `ticketsAvailable`, `revenue`, `occupancyPct`) are derived in TS from the same rows so they can never disagree.
  - `reportRoutes.ts` — two routes, one shared handler factory: `GET /admin/reports/events` (ADMIN, all events) and `GET /organizer/reports/events` (ORGANIZER, **scoped in the data layer** via `WHERE "organizerId" = req.user.id`). Shared `parseFilters` with precise 400 codes: `INVALID_STATUS`, `INVALID_DATE`, `INVALID_DATE_RANGE` (compares the **parsed Dates**, so `"2026-09-18"` vs an RFC-3339 timestamp works).
- `prisma/schema.prisma` — `Event.organizerId` (nullable FK → `User`, `onDelete: SetNull`, indexed) + `User.events` relation, so organizers *own* their events. Migration **`20261209225127_add_event_organizer`** created and applied.
- `eventTypes.ts` — new shared **`EVENT_STATUSES`** const (single source of truth for the legal statuses; `eventRoutes.ts` and the report filters both use it — the previously duplicated array is gone); `organizerId` added to the `Event` type, carried through repository and routes (now part of the public event shape).
- `prisma/seed.ts` — demo users are upserted **before** events (FK order), and two seed events now carry `organizerId` so the organizer route has real data to show.
- `src/app.ts` — mounts the reports router; `/` index lists the new `reports` surface.
- Tests — new `test/reports.test.ts` (**8 cases**): exact organizer metrics (incl. the cumulative window values 1200 → 1700), `?status` filter, `?from&?to` window, all three 400 codes, the empty-organizer case, admin row-level correctness + ordering + non-decreasing cumulative, the full 401/403 RBAC matrix (including "ADMIN is not ORGANIZER"), and `organizerId` on the public event shape.

**How it was verified**
- `npm run typecheck` — 0 errors.
- `npm test` (Vitest, `pool: "forks"`) — **50/50 passing** (was 42), with all 8 new reports cases green against real Postgres.
- One bug caught live by the tests: the first query run 500'd with `column e.ticketsavailable does not exist` — Prisma's ORM quotes camelCase identifiers for us, but raw SQL doesn't get that courtesy; Postgres folds unquoted identifiers to lowercase. Fixed by double-quoting (`e."ticketsAvailable"`, `e."organizerId"`).

**Key ideas**
1. **One deliberate raw-SQL exception.** Everything else in the project speaks Prisma ORM; this analytics query needs a window function, which Prisma has no first-class support for. The `prisma.sql` tagged template keeps every value a bound parameter — no string concatenation, no injection — and the rest of the module stays layered (routes → repository → SQL) exactly like the other features.
2. **Scoping belongs in the data layer.** The organizer's report adds `WHERE "organizerId" = :id` *before* any aggregation — other people's events never enter the row set, the counts, or the totals. Filtering the response after the fact would leak their existence (and their numbers).
3. **`ticketsSold` is derived, not stored** (`capacity − ticketsAvailable`) — the same invariant the reservation flow maintains atomically under the row lock, so the report and the reservation API can never disagree about availability.
4. **Deterministic analytics tests.** Organizers are freshly created users with exactly two owned events, so exact totals (60×20=1200, 50×10=500, 110/150→73.33%) are assertable despite other test processes sharing the database. The admin route asserts per-row values for *known fixture ids* plus structural invariants (date order, non-decreasing cumulative) instead of global sums.
5. **Parallel test processes, one database** (again): fixtures are tracked and deleted per-process; no domain-wide wipes.

