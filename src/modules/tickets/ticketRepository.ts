import { prisma } from "../../lib/prisma";
import { Ticket } from "./ticketTypes";

/**
 * The data-access layer for ticket reservations.
 *
 * This is the ONLY place that knows how tickets are stored AND how the safe,
 * no-oversell reservation works. Route handlers call `reserveTicket` and never
 * touch Prisma directly (same separation as the events module).
 *
 * WHY A TRANSACTION + A ROW LOCK?
 * A reservation is a read-then-write: "how many seats are left?" and then
 * "take one". Done naively, two concurrent requests can BOTH read "1 left" and
 * BOTH take it, overselling the event. We prevent that by running the check and
 * the write inside ONE database transaction while holding an exclusive lock on
 * the event row (`SELECT ... FOR UPDATE`). That serializes reservations for the
 * same event: whoever gets the lock first wins the last seat; everyone else
 * waits at the lock, then sees 0 left and reports "sold out".
 */

/** Thrown when the event does not exist (the route turns this into a 404). */
export class EventNotFoundError extends Error {
  constructor(
    public readonly eventId: number,
  ) {
    super(`No event with id ${eventId}`);
    this.name = "EventNotFoundError";
  }
}

/** Thrown when the event has no tickets left (the route turns this into a 409). */
export class SoldOutError extends Error {
  constructor(
    public readonly eventId: number,
  ) {
    super(`Event ${eventId} is sold out`);
    this.name = "SoldOutError";
  }
}

/** The two columns we read while holding the row lock. */
interface LockedEventRow {
  id: number;
  ticketsAvailable: number;
}

/** A raw ticket row as Prisma returns it (before mapping to our public shape). */
interface TicketRow {
  id: number;
  eventId: number;
  buyerEmail: string | null;
  createdAt: Date;
}

/** Convert a database row into the Ticket shape the API serves. */
function toTicket(row: TicketRow): Ticket {
  return {
    id: row.id,
    eventId: row.eventId,
    buyerEmail: row.buyerEmail,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The public result of a successful reservation. */
export interface ReservationResult {
  ticket: Ticket;
  /** Tickets remaining on the event AFTER this reservation. */
  ticketsAvailable: number;
}

/**
 * Reserve ONE ticket for an event, atomically and without overselling.
 *
 * Everything below runs inside a single transaction, so it is all-or-nothing:
 *   1. `SELECT ... FOR UPDATE` locks the event row for the rest of the tx.
 *   2. Confirm the event exists (otherwise EventNotFoundError → 404).
 *   3. Confirm at least one ticket is left (otherwise SoldOutError → 409).
 *   4. Decrement `ticketsAvailable` and insert the new Ticket.
 *   5. Resolving the callback COMMITS the transaction (releasing the lock).
 *      Any throw before then rolls the whole thing back.
 */
export async function reserveTicket(
  eventId: number,
  buyerEmail: string | undefined,
): Promise<ReservationResult> {
  return prisma.$transaction(async (tx) => {
    // 1) Acquire an exclusive row lock on the event. Any other reservation for
    //    the same event will block at this line until this transaction ends.
    const rows = (await tx.$queryRaw`
      SELECT "id", "ticketsAvailable"
      FROM "events"
      WHERE "id" = ${eventId}
      FOR UPDATE
    `) as LockedEventRow[];

    const locked = rows[0];

    // 2) Does the event exist?
    if (!locked) throw new EventNotFoundError(eventId);

    // 3) Any tickets left?
    if (locked.ticketsAvailable <= 0) throw new SoldOutError(eventId);

    // 4) Take one seat, then record who took it.
    await tx.event.update({
      where: { id: eventId },
      data: { ticketsAvailable: { decrement: 1 } },
    });

    const created = await tx.ticket.create({
      data: { eventId, buyerEmail: buyerEmail ?? null },
    });

    return {
      ticket: toTicket(created),
      ticketsAvailable: locked.ticketsAvailable - 1,
    };
  });
}

/**
 * List every ticket reserved for an event, newest first.
 *
 * Throws EventNotFoundError (→ 404) if the event does not exist, so the route
 * can tell "no such event" apart from "event exists but nobody reserved yet"
 * (which is a valid, empty list — 200 with `data: []`, NOT a 404).
 *
 * Ordering is `createdAt DESC` with `id DESC` as the tie-breaker, so tickets
 * created within the same millisecond still come back in a stable order.
 */
export async function listTicketsForEvent(eventId: number): Promise<Ticket[]> {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true },
  });
  if (!event) throw new EventNotFoundError(eventId);

  const rows = await prisma.ticket.findMany({
    where: { eventId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return rows.map(toTicket);
}