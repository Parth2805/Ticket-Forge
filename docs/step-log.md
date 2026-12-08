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
