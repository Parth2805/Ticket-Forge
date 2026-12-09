import { EventStatus } from "../events/eventTypes";

/**
 * Shared shapes for the reports module (Step 6).
 *
 * The report is a READ-ONLY analytics view over events: per-event revenue
 * and occupancy, ordered by event date, with running totals. Nothing here
 * mutates data — a report is a pure function of the current database state
 * plus the (validated) filters.
 */

/** The validated, repository-ready form of the query string. */
export interface ReportFilters {
  /** Only events in this status (omitted = all statuses). */
  status?: EventStatus;
  /** Inclusive lower bound on event date (omitted = no lower bound). */
  from?: Date;
  /** Inclusive upper bound on event date (omitted = no upper bound). */
  to?: Date;
  /** Only events owned by this user (the ORGANIZER route always sets this). */
  organizerId?: number;
}

/** One row of the report: a single event plus its computed metrics. */
export interface EventReportRow {
  id: number;
  title: string;
  venue: string;
  city: string;
  /** ISO-8601 date string. */
  date: string;
  capacity: number;
  price: number;
  currency: string;
  status: EventStatus;
  /** tickets = capacity - ticketsAvailable (the same invariant the
   * reservation flow maintains atomically). */
  ticketsSold: number;
  ticketsAvailable: number;
  /** ticketsSold * price, in whole units of `currency`. */
  revenue: number;
  /** ticketsSold / capacity * 100, rounded to 2 decimals (0 if capacity is 0). */
  occupancyPct: number;
  /**
   * Revenue summed over all reported events up to and including this one,
   * in report order (by event date). Computed with a SQL window function
   * (SUM(...) OVER (ORDER BY date)), not in JavaScript.
   */
  cumulativeRevenue: number;
}

/** Aggregates over the whole (filtered) result set. */
export interface ReportTotals {
  events: number;
  capacity: number;
  ticketsSold: number;
  ticketsAvailable: number;
  revenue: number;
  /** Total ticketsSold / total capacity * 100, rounded to 2 decimals. */
  occupancyPct: number;
}

/** The full report as served by both /admin/reports/events and
 * /organizer/reports/events (the latter is scoped to one organizer). */
export interface EventReport {
  /** Server time the report was computed (ISO string) — reports are a snapshot. */
  generatedAt: string;
  /** The date window applied, or null when no window was requested. */
  window: { from: string; to: string } | null;
  /** The status filter applied, or null. */
  status: EventStatus | null;
  /** Rows ordered by event date (then id, to break ties deterministically). */
  events: EventReportRow[];
  totals: ReportTotals;
}
