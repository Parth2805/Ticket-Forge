/**
 * The shape of a Ticket resource as served by this API.
 *
 * Mirrors the events module's convention of keeping the public shape in one
 * shared place so the route handlers and the repository agree on the same
 * fields instead of each re-describing them.
 */
export interface Ticket {
  id: number;
  eventId: number;
  /** Who reserved it (`null` = anonymous). */
  buyerEmail: string | null;
  /** ISO-8601 timestamp of when the ticket was reserved. */
  createdAt: string;
}