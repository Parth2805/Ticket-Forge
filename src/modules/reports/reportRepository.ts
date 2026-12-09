import { Prisma } from "@prisma/client";
import { prisma } from "../../lib/prisma";
import { EventStatus } from "../events/eventTypes";
import {
  EventReport,
  EventReportRow,
  ReportFilters,
} from "./reportTypes";

/**
 * The data-access layer for reports (Step 6).
 *
 * Why raw SQL here instead of Prisma's query builder? Because this is a pure
 * ANALYTICS query: it needs a window function (`SUM(...) OVER (ORDER BY ...)`
 * for the running revenue total), and Prisma has no first-class window
 * support — `$queryRaw` with the `prisma.sql` tagged template is the
 * documented way to write parameterized raw SQL (no string concatenation, no
 * injection risk).
 *
 * Every other module talks to Prisma's ORM layer; this is the one deliberate
 * exception, kept behind the same "routes never touch the database" rule.
 */

/** What the SQL query returns per event (before we derive the pct fields). */
interface ReportRow {
  id: number;
  title: string;
  venue: string;
  city: string;
  date: Date;
  capacity: number;
  price: number;
  currency: string;
  status: string;
  ticketsSold: number;
  ticketsAvailable: number;
  revenue: number;
  cumulativeRevenue: number;
}

/** Round to 2 decimals — the precision we promise for all *Pct fields. */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function occupancyPct(ticketsSold: number, capacity: number): number {
  if (capacity <= 0) return 0;
  return round2((ticketsSold / capacity) * 100);
}

/**
 * Build the optional WHERE clause from the validated filters.
 * Each condition is a Prisma `SQL` fragment — values are bound as parameters,
 * never interpolated into the SQL text.
 */
function buildWhere(filters: ReportFilters) {
  const conditions: ReturnType<typeof Prisma.sql>[] = [];
  if (filters.status !== undefined) {
    conditions.push(Prisma.sql`e.status = ${filters.status}`);
  }
  if (filters.from !== undefined) {
    conditions.push(Prisma.sql`e.date >= ${filters.from}`);
  }
  if (filters.to !== undefined) {
    conditions.push(Prisma.sql`e.date <= ${filters.to}`);
  }
  if (filters.organizerId !== undefined) {
    conditions.push(Prisma.sql`e."organizerId" = ${filters.organizerId}`);
  }
  if (conditions.length === 0) return Prisma.empty;
  return Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;
}

/**
 * Compute the revenue/occupancy report for the filtered set of events.
 *
 * The source of truth for "how many tickets are sold" is
 * `capacity - ticketsAvailable` — the same invariant the reservation flow
 * maintains atomically (see ticketRepository), so the report can never
 * disagree with the reservation API about availability.
 *
 * `cumulativeRevenue` is computed by a WINDOW FUNCTION in Postgres:
 *   SUM(revenue) OVER (ORDER BY e.date, e.id)
 * i.e. a running total across the result set in report order.
 */
export async function getEventsReport(
  filters: ReportFilters = {},
): Promise<EventReport> {
  const rows: ReportRow[] = await prisma.$queryRaw`
    SELECT
      e.id,
      e.title,
      e.venue,
      e.city,
      e.date,
      e.capacity,
      e.price,
      e.currency,
      e.status,
      (e.capacity - e."ticketsAvailable")::int AS "ticketsSold",
      e."ticketsAvailable",
      ((e.capacity - e."ticketsAvailable") * e.price)::int AS "revenue",
      SUM((e.capacity - e."ticketsAvailable") * e.price)
        OVER (ORDER BY e.date, e.id)::int AS "cumulativeRevenue"
    FROM events e
    ${buildWhere(filters)}
    ORDER BY e.date, e.id
  `;

  const events: EventReportRow[] = rows.map((r) => ({
    id: r.id,
    title: r.title,
    venue: r.venue,
    city: r.city,
    date: r.date.toISOString(),
    capacity: r.capacity,
    price: r.price,
    currency: r.currency,
    status: r.status as EventStatus,
    ticketsSold: r.ticketsSold,
    ticketsAvailable: r.ticketsAvailable,
    revenue: r.revenue,
    occupancyPct: occupancyPct(r.ticketsSold, r.capacity),
    cumulativeRevenue: r.cumulativeRevenue,
  }));

  // Totals over the (already filtered) set — simple, and always consistent
  // with the rows above because they derive from the same numbers.
  const capacity = events.reduce((sum, e) => sum + e.capacity, 0);
  const ticketsSold = events.reduce((sum, e) => sum + e.ticketsSold, 0);
  const ticketsAvailable = events.reduce((sum, e) => sum + e.ticketsAvailable, 0);
  const revenue = events.reduce((sum, e) => sum + e.revenue, 0);

  return {
    generatedAt: new Date().toISOString(),
    window:
      filters.from !== undefined && filters.to !== undefined
        ? { from: filters.from.toISOString(), to: filters.to.toISOString() }
        : null,
    status: filters.status ?? null,
    events,
    totals: {
      events: events.length,
      capacity,
      ticketsSold,
      ticketsAvailable,
      revenue,
      occupancyPct: occupancyPct(ticketsSold, capacity),
    },
  };
}
