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
| Local runtime    | Docker Compose        |

## Requirements

- **Node.js 18+** (LTS recommended)
- **Docker** — required from Step 2 onwards (runs PostgreSQL)

## Getting started

```bash
npm install
npm run dev
```

Then open:

- API index:   http://localhost:3000/
- Health check: http://localhost:3000/health

## Scripts

| Command             | What it does                          |
| ------------------- | ------------------------------------- |
| `npm run dev`       | Run with auto-reload (development)    |
| `npm run build`     | Compile TypeScript → `dist/`          |
| `npm start`         | Run the compiled build                |
| `npm run typecheck` | Type-check without emitting files     |

## Project structure

```
ticketforge/
├─ src/
│  ├─ app.ts        # Express app factory (routes + middleware) — testable, no port
│  ├─ server.ts     # Entry point: reads config, opens the port
│  └─ modules/      # Feature modules (added in later steps)
├─ package.json
├─ tsconfig.json
├─ .env.example
└─ README.md
```

## Roadmap

- [x] **Step 0 — Foundations:** Node + TypeScript + Express, `/health` route, tooling
- [ ] **Step 1 — REST fundamentals:** conventions, status codes, a first real resource
- [ ] **Step 2 — Data model:** Postgres + Prisma schema for events/tickets
- [ ] **Step 3 — Events CRUD:** full request → DB → response pipeline + validation
- [ ] **Step 4 — Auth + RBAC:** JWT, refresh tokens, role guards
- [ ] **Step 5 — Orders & safe reservation:** transactions + concurrency (raw SQL)
- [ ] **Step 6 — Reports:** aggregations & window functions (raw SQL)
- [ ] **Step 7 — Testing + docs:** unit + integration tests, OpenAPI/Swagger
- [ ] **Step 8 — Cloud (optional):** deploy to AWS or Azure

---

*This repository is a learning artifact; feel free to fork and follow along step by step.*