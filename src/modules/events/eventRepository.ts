import { Event, EventStatus } from "./eventTypes";

/**
 * In-memory "database".
 *
 * This is the ONLY place that knows where events live right now. Route
 * handlers call these functions instead of touching the array directly. In
 * Step 2 we replace the bodies of these two functions with real Postgres
 * queries, and NOTHING in the routes has to change. That decoupling —
 * separating "where data comes from" from "how we serve it over HTTP" — is
 * the whole point of this file.
 */
const events: Event[] = [
  {
    id: 1,
    title: "Neon Nights: Synthwave Live",
    description: "A high-energy synthwave performance with live visuals.",
    venue: "The Warehouse",
    city: "Austin, TX",
    date: "2026-09-18T20:00:00Z",
    capacity: 500,
    ticketsAvailable: 120,
    price: 45,
    currency: "USD",
    status: "on_sale",
  },
  {
    id: 2,
    title: "Jazz in the Garden",
    description: "An evening of classic jazz under the stars.",
    venue: "City Park Pavilion",
    city: "Portland, OR",
    date: "2026-10-02T19:00:00Z",
    capacity: 200,
    ticketsAvailable: 0,
    price: 30,
    currency: "USD",
    status: "sold_out",
  },
  {
    id: 3,
    title: "Founders & Future: Tech Talks",
    description: "Startup founders share what actually works in 2026.",
    venue: "Innovation Hall",
    city: "San Francisco, CA",
    date: "2026-11-11T18:30:00Z",
    capacity: 1000,
    ticketsAvailable: 640,
    price: 0,
    currency: "USD",
    status: "scheduled",
  },
];

/**
 * List events, optionally filtered by status.
 * Returns a fresh array copy so callers can never mutate the source.
 */
export function listEvents(status?: EventStatus): Event[] {
  if (status) {
    return events.filter((event) => event.status === status);
  }
  return [...events];
}

/**
 * Find a single event by id.
 * Returns undefined when it does not exist (the route turns that into a 404).
 */
export function getEventById(id: number): Event | undefined {
  return events.find((event) => event.id === id);
}
