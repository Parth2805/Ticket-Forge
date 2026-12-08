/**
 * The shape of an Event resource as served by this API.
 *
 * Keeping this in its own file means the route handlers, the repository,
 * and (later) the Postgres layer all agree on ONE shared definition instead
 * of each re-describing the same fields.
 */
export type EventStatus = "on_sale" | "sold_out" | "scheduled";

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
}
