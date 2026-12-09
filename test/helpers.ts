import request from "supertest";
import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import { createApp } from "../src/app";
import { prisma } from "../src/lib/prisma";

/**
 * A single Express app for every test in a file.
 *
 * `createApp()` builds the app WITHOUT calling `listen()`, so supertest can
 * drive it over ephemeral sockets without colliding with any real server on
 * port 3000. This is precisely why app.ts and server.ts are split.
 */
const app = createApp();

export { app };

/** A valid email we can reuse for "with buyer" cases. */
export const validEmail = "parth@example.com";

/** The subset of Event columns a test fixture may set. */
type EventOverrides = Partial<{
  id: number;
  title: string;
  description: string;
  venue: string;
  city: string;
  date: Date;
  capacity: number;
  ticketsAvailable: number;
  price: number;
  currency: string;
  status: string;
  organizerId: number | null;
}>;

/**
 * Event ids created by THIS test process, tracked so we can clean them up
 * without touching the seed data (events 1-3).
 */
const createdEventIds: number[] = [];

/** True when a Prisma error is a unique-constraint violation (code P2002). */
function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: string }).code === "P2002"
  );
}

/**
 * Allocate an event id that won't collide.
 *
 * We can't use a simple local counter: the seed inserts ids 1-3 with explicit
 * values (without advancing the serial sequence), and test files may run in
 * PARALLEL processes against the SAME database. So we pick just above the
 * current max id, and `createEvent` retries if another process grabs it first.
 */
async function allocateEventId(): Promise<number> {
  const { _max } = await prisma.event.aggregate({ _max: { id: true } });
  return Math.max(1000, (_max.id ?? 0) + 1);
}

/** Create an isolated event for a test and remember it for cleanup. */
export async function createEvent(overrides: EventOverrides = {}) {
  const { id, ...rest } = overrides;
  let event;
  for (let attempt = 0; attempt < 5; attempt++) {
    const chosenId = id ?? (await allocateEventId());
    try {
      event = await prisma.event.create({
        data: {
          id: chosenId,
          title: `Test Event ${chosenId}`,
          description: "Created by the test suite",
          venue: "Test Venue",
          city: "Test City",
          date: new Date("2026-09-18T20:00:00Z"),
          capacity: 100,
          ticketsAvailable: 100,
          price: 25,
          currency: "USD",
          status: "on_sale",
          ...rest,
        },
      });
      break;
    } catch (err) {
      // A caller-provided id colliding is a real bug (fail loudly). Only an
      // auto-allocated id that lost a race gets retried on the next id up.
      if (id !== undefined || !isUniqueConstraintError(err)) throw err;
    }
  }
  if (!event) throw new Error("Could not allocate a unique event id");
  createdEventIds.push(event.id);
  return event;
}

/**
 * Delete every fixture this test process created:
 *  - the events (their tickets go too, via ON DELETE CASCADE),
 *  - the users (their refresh tokens go too, via ON DELETE CASCADE).
 */
export async function resetFixtures() {
  if (createdEventIds.length > 0) {
    await prisma.event.deleteMany({ where: { id: { in: createdEventIds } } });
    createdEventIds.length = 0;
  }
  // Users: only the ones THIS process created (tracked below). A domain-wide
  // delete would race with other test files running in parallel against the
  // same database. Deletion cascades to each user's refresh tokens.
  if (createdUserEmails.length > 0) {
    await prisma.user.deleteMany({ where: { email: { in: createdUserEmails } } });
    createdUserEmails.length = 0;
  }
}

/** Remember an API-created user (e.g. via /auth/register) for cleanup. */
export function trackUserEmail(email: string) {
  createdUserEmails.push(email);
}

/**
 * User emails created by THIS test process, tracked for cleanup. (Emails are
 * random per call, so test files running in parallel can never collide.)
 */
const createdUserEmails: string[] = [];

/**
 * Create a user DIRECTLY in the database.
 *
 * Why not go through /auth/register? Because register always creates an
 * ATTENDEE, and the RBAC tests also need ORGANIZER and ADMIN accounts.
 * The plaintext credentials are returned so the test can still log in via
 * the real API — the full auth flow stays exercised end-to-end.
 */
export async function createUser(
  overrides: {
    email?: string;
    password?: string;
    name?: string;
    role?: string;
  } = {},
) {
  const email = overrides.email ?? `user-${randomUUID()}@example.com`;
  const password = overrides.password ?? "password123";
  // 4 bcrypt rounds instead of 10 — plenty for tests, much faster.
  const passwordHash = await bcrypt.hash(password, 4);
  await prisma.user.create({
    data: {
      email,
      passwordHash,
      name: overrides.name ?? "Test User",
      role: overrides.role ?? "ATTENDEE",
    },
  });
  createdUserEmails.push(email);
  return { email, password };
}

/** Log in through the public API; resolves { user, accessToken, refreshToken }. */
export async function loginAs(email: string, password: string) {
  const res = await request(app).post("/auth/login").send({ email, password });
  if (res.status !== 200) {
    throw new Error(`loginAs failed: ${res.status} ${res.text}`);
  }
  return res.body;
}

/** Create a user AND log them in — one call for tests that just need a token. */
export async function authedUser(
  overrides: Parameters<typeof createUser>[0] = {},
) {
  const { email, password } = await createUser(overrides);
  return loginAs(email, password);
}

/** An Authorization header value for a given access token. */
export function bearer(accessToken: string): string {
  return `Bearer ${accessToken}`;
}