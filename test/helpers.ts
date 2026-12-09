import request from "supertest";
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

/** Delete every fixture event (its tickets go too, via ON DELETE CASCADE). */
export async function resetFixtures() {
  if (createdEventIds.length === 0) return;
  await prisma.event.deleteMany({ where: { id: { in: createdEventIds } } });
  createdEventIds.length = 0;
}