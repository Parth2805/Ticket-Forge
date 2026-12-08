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
