# TicketForge API

A RESTful **event & ticketing** API built with **Node.js, TypeScript, Express and PostgreSQL** — a portfolio/learning project that demonstrates production-style backend engineering: clean REST design, real SQL (transactions, concurrency, aggregations), auth + RBAC, testing, and cloud-portability.

> Built intentionally **step by step**. Each step is runnable and documented so the whole thing can be rebuilt from scratch.

## What it does (target)

- Create & manage **events** (CRUD, search, filtering, pagination)
- Manage **ticket types** per event (capacity, pricing)
- **Reserve tickets safely** — transactional, race-condition-proof (no overselling)
- **Role-based access**: attendee / organizer / admin
- **Organizer reports**: revenue & occupancy analytics (advanced SQL)

## Tech stack

| Layer            | Choice                |
| ---------------- | --------------------- |
| Runtime          | Node.js               |
| Language         | TypeScript            |
| Web framework    | Express               |
| Database         | PostgreSQL            |
| ORM / migrations | Prisma                |
| Database host    | Neon (managed Postgres) — or any Postgres |

## Requirements

- **Node.js 18+** (LTS recommended)
- **A PostgreSQL database** — Neon (used in this project) or any Postgres (local, Supabase, RDS…). The app connects via `DATABASE_URL` in `.env`.

## Getting started

```bash
# 1. Install dependencies
npm install

# 2. Create your .env (copy the template, then set DATABASE_URL to your Postgres)
cp .env.example .env   # Windows:  copy .env.example .env

# 3. Create the database schema
npm run db:migrate

# 4. (Optional) Load the 3 demo events
npm run db:seed

# 5. Run the API
npm run dev
```

Then open:

- API index:   http://localhost:3000/
- Health check: http://localhost:3000/health
- **API docs (Swagger UI):** http://localhost:3000/docs
- **OpenAPI 3 spec:** http://localhost:3000/openapi.json

## Scripts

| Command               | What it does                            |
| --------------------- | --------------------------------------- |
| `npm run dev`         | Run with auto-reload (development)      |
| `npm run build`       | Compile TypeScript → `dist/`            |
| `npm start`           | Run the compiled build                  |
| `npm run typecheck`   | Type-check without emitting files       |
| `npm run db:migrate`  | Create & apply a Prisma migration       |
| `npm run db:seed`     | Upsert 3 demo events + 3 demo users (idempotent) |
| `npm run db:generate` | Regenerate the Prisma client            |
| `npm run db:push`     | Push the schema to the DB (no migration)|
| `npm test`            | Run the integration test suite once     |
| `npm run test:watch`  | Run the tests in watch mode             |

## Project structure

```
ticketforge/
├─ src/
│  ├─ app.ts                       # Express app factory (routes + middleware) — testable, no port
│  ├─ server.ts                    # Entry point: reads config, opens the port
│  ├─ lib/
│  │  └─ prisma.ts                 # Shared PrismaClient singleton (loads .env)
│  ├─ docs/
│  │  └─ openapi.ts                # Hand-written OpenAPI 3.0 spec (Step 7)
│  └─ modules/
│     ├─ events/                   # Events feature (Step 1)
│     │  ├─ eventTypes.ts          #   shared Event model + status type
│     │  ├─ eventRepository.ts     #   data access (Prisma → Postgres)
│     │  └─ eventRoutes.ts         #   HTTP layer (Router, validation, status codes)
│     ├─ tickets/                  # Ticket reservation (Step 3)
│     │  ├─ ticketTypes.ts         #   shared Ticket model
│     │  ├─ ticketRepository.ts    #   data access (transactional, no-oversell reserve)
│     │  └─ ticketRoutes.ts        #   HTTP layer (POST /events/:id/tickets)
│     ├─ auth/                     # Auth + RBAC (Step 5)
│     │  ├─ authTypes.ts           #   Role, error classes, Express request typing
│     │  ├─ authTokens.ts          #   JWT access tokens + refresh-token rotation
│     │  ├─ authRepository.ts      #   bcrypt login + token persistence
│     │  ├─ authGuards.ts          #   requireAuth / requireRole middleware
│     │  └─ authRoutes.ts          #   /auth/register|login|refresh|logout|me
│     ├─ admin/                    # Admin-only endpoints (Step 5)
│        └─ adminRoutes.ts         #   GET /admin/users (ADMIN only)
 │     └─ reports/                  # Revenue & occupancy analytics (Step 6)
 │        ├─ reportTypes.ts         #   shared report types + filters
 │        ├─ reportRepository.ts    #   raw-SQL analytics (window functions)
 │        └─ reportRoutes.ts        #   GET /admin|organizer/reports/events
├─ prisma/
│  ├─ schema.prisma                # Prisma schema — source of truth for the DB
│  ├─ seed.ts                      # idempotent demo data (npm run db:seed)
│  └─ migrations/                  # SQL migrations (applied to the database)
├─ test/                           # Vitest + Supertest integration tests
│  ├─ helpers.ts                   #   shared app + fixtures/cleanup
│  ├─ app.test.ts                  #   /, /health, JSON 404
│  ├─ events.test.ts               #   GET /events, GET /events/:id
│  ├─ tickets.test.ts              #   POST /events/:id/tickets (+ no-oversell race)
│  ├─ auth.test.ts                 #   register/login/refresh/logout/me + RBAC
 │  └─ reports.test.ts              #   organizer/admin reports, filters, RBAC
├─ vitest.config.ts                # Vitest runner config
├─ .env.example                    # environment template (copy to .env)
├─ package.json
├─ tsconfig.json
└─ README.md
```

## Auth & RBAC (Step 5)

Reservation endpoints now require a session; read endpoints stay public.

| Method | Path                | Access                    |
| ------ | ------------------- | ------------------------- |
| POST   | `/auth/register`    | public (creates ATTENDEE) |
| POST   | `/auth/login`       | public                    |
| POST   | `/auth/refresh`     | public (needs refresh token) |
| POST   | `/auth/logout`      | public (needs refresh token) |
| GET    | `/auth/me`          | any logged-in user        |
| POST   | `/events/:id/tickets` | any logged-in user      |
| GET    | `/admin/users`      | ADMIN only                |

```bash
# Register → { user, accessToken, refreshToken }
curl -X POST http://localhost:3000/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"you@example.com","password":"secret123"}'

# Use the access token (15-min lifetime)
curl http://localhost:3000/auth/me -H "Authorization: Bearer $ACCESS_TOKEN"

# Refresh before it expires (the old refresh token is retired on use)
curl -X POST http://localhost:3000/auth/refresh \
  -H 'Content-Type: application/json' \
  -d "{\"refreshToken\":\"$REFRESH_TOKEN\"}"
```

**Demo accounts** (after `npm run db:seed`, dev only):
`attendee@ticketforge.dev` / `organizer@ticketforge.dev` / `admin@ticketforge.dev`,
passwords `attendee123` / `organizer123` / `admin123`.

**Design notes**
- Access token = short-lived JWT (15 min) — verified with pure crypto, no DB hit per request.
- Refresh token = opaque 384-bit value (7-day lifetime); only its **SHA-256 hash** is stored.
  Single-use with rotation; reusing a retired token revokes the user's whole token family.
- `JWT_SECRET` is required in production; dev falls back to a constant with a loud warning.

## Reports (Step 6)

Read-only **revenue & occupancy analytics**, built on the events + tickets data.

| Method | Path                       | Access     | Scope                          |
| ------ | -------------------------- | ---------- | ------------------------------ |
| GET    | `/admin/reports/events`    | ADMIN only | every event                    |
| GET    | `/organizer/reports/events`| ORGANIZER  | only their events (`organizerId`) |

**Query filters** (both routes, all optional):

| Param    | Meaning                                          | Error on bad value        |
| -------- | ------------------------------------------------ | ------------------------- |
| `status` | one of `on_sale`, `sold_out`, `scheduled`        | 400 `INVALID_STATUS`      |
| `from`   | inclusive lower bound on `event.date` (any parseable date) | 400 `INVALID_DATE` |
| `to`     | inclusive upper bound on `event.date`            | 400 `INVALID_DATE` (or 400 `INVALID_DATE_RANGE` if `from > to`) |

```bash
# Organizer: their own report (all time)
curl http://localhost:3000/organizer/reports/events -H "Authorization: Bearer $ORG_TOKEN"

# Admin: everything, only sold-out events in a date window
curl "http://localhost:3000/admin/reports/events?status=sold_out&from=2026-09-01&to=2026-12-31" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

**Response shape** (`200`, wrapped in `{ data }`):

```jsonc
{
  "data": {
    "generatedAt": "2026-12-09T22:55:47.000Z",
    "window": { "from": "2026-09-01T00:00:00.000Z", "to": "2026-12-31T00:00:00.000Z" } // or null when no ?from&?to
    "status": "sold_out",                                // or null when unfiltered
    "events": [
      {
        "id": 2, "title": "…", "venue": "…", "city": "…",
        "date": "…", "capacity": 150, "price": 10, "currency": "USD",
        "status": "sold_out",
        "ticketsSold": 150, "ticketsAvailable": 0,
        "revenue": 1500,                                  // ticketsSold × price
        "occupancyPct": 100,                              // ticketsSold / capacity × 100, 2 dp
        "cumulativeRevenue": 2700                         // running total in report order
      }
    ],
    "totals": {
      "events": 2, "capacity": 250, "ticketsSold": 110,
      "ticketsAvailable": 40, "revenue": 1700, "occupancyPct": 73.33
    }
  }
}
```

**Design notes**
- Events are sorted by `date` (then `id`) and `cumulativeRevenue` is a **running total** computed in Postgres with a window function: `SUM(revenue) OVER (ORDER BY date, id)`. This is the one deliberate exception to the Prisma-ORM-only rule — Prisma has no first-class window support, and `prisma.sql`/`Prisma.sql` keeps the SQL fully parameterized (no injection).
- `ticketsSold` is derived as `capacity − ticketsAvailable` — the same invariant the reservation flow maintains atomically, so the report can never disagree with the reservation API.
- The organizer route **scopes in the data layer** (`WHERE organizerId = <req.user.id>`), never in the response — other people's events simply don't appear in the result set, the row counts, or the totals.
- Unowned events (`organizerId = null`) are invisible to every organizer and visible only to the admin route.

## API docs (Step 7)

A hand-written **OpenAPI 3.0** spec (`src/docs/openapi.ts`) documents every route,
with shared schemas for `Event`, `Ticket`, `User`, `Session`, the auth `Error`
shape, and the report payloads — plus a `bearerAuth` security scheme on every
protected operation.

| URL                | What you get                                    |
| ------------------ | ----------------------------------------------- |
| `/docs`            | Interactive **Swagger UI** (try requests in the browser; the "Authorize" button takes a bearer token) |
| `/openapi.json`    | The raw **OpenAPI 3.0 spec** (JSON) — for codegen tools, clients, or tests |

```bash
# The spec is just JSON — pipe it anywhere:
curl http://localhost:3000/openapi.json
```

**Design notes**
- The spec is a plain typed TypeScript object — **no decorators or reflection**.
  One reviewed data file is the single source of truth for "what the API looks like",
  and the only runtime dependency added is `swagger-ui-express` (to render `/docs`).
- `/docs` is a canonical trailing-slash URL: `GET /docs` → **301** → `/docs/`
  (browsers follow it transparently; the test suite asserts both hops).
- The tests pin the spec to the implementation: every shipped path must be present,
  and the served JSON must deep-equal the exported `openApiSpec` object.

## Roadmap

- [x] **Step 0 — Foundations:** Node + TypeScript + Express, `/health` route, tooling
- [x] **Step 1 — Events (read):** `GET /events`, `GET /events/:id`, `?status=` filtering, consistent status codes
- [x] **Step 2 — Live data:** Prisma + Postgres (Neon) — schema, migrations, async repository, idempotent seed
- [x] **Step 3 — Ticket reservation:** `POST /events/:id/tickets` — transactional, race-condition-proof (no overselling)
- [x] **Step 4 — Ticket history:** `GET /events/:id/tickets` — list reserved tickets
- [x] **Step 5 — Auth + RBAC:** JWT access tokens, rotating refresh tokens, attendee / organizer / admin guards
- [x] **Step 6 — Reports:** revenue & occupancy analytics (aggregations, window functions)
- [x] **Step 7 — Testing + docs:** integration test suite, OpenAPI 3 spec + Swagger UI at `/docs` & `/openapi.json`
- [ ] **Step 8 — Cloud (optional):** deploy to AWS or Azure

---

*This repository is a learning artifact; feel free to fork and follow along step by step.*