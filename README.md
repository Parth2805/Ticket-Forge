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
│     └─ admin/                    # Admin-only endpoints (Step 5)
│        └─ adminRoutes.ts         #   GET /admin/users (ADMIN only)
├─ prisma/
│  ├─ schema.prisma                # Prisma schema — source of truth for the DB
│  ├─ seed.ts                      # idempotent demo data (npm run db:seed)
│  └─ migrations/                  # SQL migrations (applied to the database)
├─ test/                           # Vitest + Supertest integration tests
│  ├─ helpers.ts                   #   shared app + fixtures/cleanup
│  ├─ app.test.ts                  #   /, /health, JSON 404
│  ├─ events.test.ts               #   GET /events, GET /events/:id
│  ├─ tickets.test.ts              #   POST /events/:id/tickets (+ no-oversell race)
│  └─ auth.test.ts                 #   register/login/refresh/logout/me + RBAC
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

## Roadmap

- [x] **Step 0 — Foundations:** Node + TypeScript + Express, `/health` route, tooling
- [x] **Step 1 — Events (read):** `GET /events`, `GET /events/:id`, `?status=` filtering, consistent status codes
- [x] **Step 2 — Live data:** Prisma + Postgres (Neon) — schema, migrations, async repository, idempotent seed
- [x] **Step 3 — Ticket reservation:** `POST /events/:id/tickets` — transactional, race-condition-proof (no overselling)
- [x] **Step 4 — Ticket history:** `GET /events/:id/tickets` — list reserved tickets
- [x] **Step 5 — Auth + RBAC:** JWT access tokens, rotating refresh tokens, attendee / organizer / admin guards
- [ ] **Step 6 — Reports:** revenue & occupancy analytics (aggregations, window functions)
- [ ] **Step 7 — Testing + docs:** unit + integration tests, OpenAPI/Swagger
- [ ] **Step 8 — Cloud (optional):** deploy to AWS or Azure

---

*This repository is a learning artifact; feel free to fork and follow along step by step.*