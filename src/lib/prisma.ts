import "dotenv/config";
import { PrismaClient } from "@prisma/client";

/**
 * A single, shared PrismaClient for the whole app.
 *
 * PrismaClient opens a connection pool, so we want exactly one instance for
 * the process — not one per request. This module is imported by the
 * repository, so every layer shares the same client.
 *
 * NOTE: `import "dotenv/config"` at the top loads the project's `.env` into
 * `process.env` BEFORE the PrismaClient below is created. This is required
 * because the Prisma *client* does not auto-load `.env` the way the Prisma
 * *CLI* does — it reads `env("DATABASE_URL")` straight from the environment
 * at query time.
 *
 * The `globalThis` cache is a dev-only trick: during `tsx watch` the process
 * restarts on file changes and re-imports this module, which would otherwise
 * create a fresh client (and leak the old pool) on every save. Caching it on
 * globalThis means hot-reloads reuse the one live connection. In production
 * there is no restart loop, so the plain instance is used.
 */
const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
