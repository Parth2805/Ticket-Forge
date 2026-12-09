/**
 * The shape of an Event resource as served by this API.
 *
 * Keeping this in its own file means the route handlers, the repository,
 * and (later) the Postgres layer all agree on ONE shared definition instead
 * of each re-describing the same fields.
 */
export type EventStatus = "on_sale" | "sold_out" | "scheduled";

/**
 * The ONE authoritative list of legal status values — used both by the routes
 * (to validate ?status) and by the reports module (Step 6) to share the same
 * rule instead of each re-listing the strings.
 */
export const EVENT_STATUSES: readonly EventStatus[] = [
  "on_sale",
  "sold_out",
  "scheduled",
];

export interface Event {
  id: number;
  title: string;
  description: string;
  venue: string;
  city: string;
  /** ISO-8601 date string, e.g. "2026-09-18T20:00:00Z". */
  date: string;
  capacity: number;
  ticketsAvailable: number;
  /** Price in whole units of `currency` (0 = free). */
  price: number;
  currency: string;
  status: EventStatus;
  /** The organizer account that owns this event, or null (Step 6). */
  organizerId: number | null;
}
