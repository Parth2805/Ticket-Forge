import { defineConfig } from "vitest/config";

/**
 * Vitest configuration.
 *
 * - `environment: "node"` — these are backend/HTTP tests, no browser needed.
 * - `pool: "forks"` — run each test file in its OWN node process. This gives
 *   every file a fresh module graph (and therefore a fresh PrismaClient), so
 *   test files can't leak state into each other. It also sidesteps any
 *   worker-thread quirks with Prisma's native query engine.
 * - Generous `testTimeout` — the concurrency test opens several real
 *   transactions against the remote (Neon) database, so it is network-bound.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    pool: "forks",
    testTimeout: 20000,
    hookTimeout: 20000,
  },
});