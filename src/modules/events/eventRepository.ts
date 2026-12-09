import { prisma } from "../../lib/prisma";
import { Event, EventStatus } from "./eventTypes";

/**
 * The data-access layer.
 *
 * This is the ONLY place in the codebase that knows how events are stored.
 * Route handlers call these functions and never touch Prisma (or, before
 * this step, the in-memory array) directly.
 *
 * In Step 1 the bodies were backed by an in-memory array. In Step 2 they
 * are backed by real Postgres queries via Prisma — but the SHAPES the routes
 * rely on are the same: `listEvents(status?)` and `getEventById(id)`. The
 * one intentional change is that they are now ASYNC (database I/O is
 * asynchronous), so the routes `await` them.
 */

/** A raw row as Prisma returns it (before we map to our public Event shape). */
interface EventRow {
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
}

/** Convert a database row into the Event shape the API serves. */
function toEvent(row: EventRow): Event {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    venue: row.venue,
    city: row.city,
    date: row.date.toISOString(),
    capacity: row.capacity,
    ticketsAvailable: row.ticketsAvailable,
    price: row.price,
    currency: row.currency,
    status: row.status as EventStatus,
    organizerId: row.organizerId,
  };
}

/**
 * List events, optionally filtered by status.
 * Results are ordered by id so responses are stable and predictable.
 */
export async function listEvents(
  status?: EventStatus,
): Promise<Event[]> {
  const rows = await prisma.event.findMany({
    where: status ? { status } : undefined,
    orderBy: { id: "asc" },
  });
  return rows.map(toEvent);
}

/**
 * Find a single event by id.
 * Returns null when it does not exist (the route turns that into a 404).
 */
export async function getEventById(id: number): Promise<Event | null> {
  const row = await prisma.event.findUnique({ where: { id } });
  return row ? toEvent(row) : null;
}
