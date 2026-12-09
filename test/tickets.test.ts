import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import {
  app,
  createEvent,
  resetFixtures,
  validEmail,
  createUser,
  loginAs,
  bearer,
} from "./helpers";
import { prisma } from "../src/lib/prisma";

/**
 * POST /events/:id/tickets — the reservation endpoint.
 *
 * These are INTEGRATION tests: they run against the real (Neon) Postgres via
 * the shared PrismaClient. That is deliberate — the whole point of the
 * concurrency test below is the `SELECT ... FOR UPDATE` row lock, which only
 * exists once, inside a real transaction against a real database.
 */
describe("ticket reservation", () => {
  afterAll(async () => {
    await resetFixtures();
  });

  // Step 5: reservations require a valid session. One buyer is created for
  // the whole file (random email → safe against parallel test files).
  let buyerToken: string;
  let buyerEmail: string;
  beforeAll(async () => {
    const { email, password } = await createUser();
    const session = await loginAs(email, password);
    buyerToken = session.accessToken;
    buyerEmail = session.user.email;
  });

  it("reserves a ticket for a buyer email and decrements availability (201)", async () => {
    const ev = await createEvent({ ticketsAvailable: 5 });

    const res = await request(app)
      .post(`/events/${ev.id}/tickets`)
      .set("Authorization", bearer(buyerToken))
      .send({ buyerEmail: validEmail });

    expect(res.status).toBe(201);
    expect(res.body.data.ticket.eventId).toBe(ev.id);
    expect(res.body.data.ticket.buyerEmail).toBe(validEmail);
    expect(res.body.data.event.ticketsAvailable).toBe(4); // 5 - 1
  });

  it("attributes the ticket to the session user when no buyerEmail is sent (201)", async () => {
    const ev = await createEvent({ ticketsAvailable: 5 });

    const res = await request(app)
      .post(`/events/${ev.id}/tickets`)
      .set("Authorization", bearer(buyerToken));

    expect(res.status).toBe(201);
    expect(res.body.data.ticket.buyerEmail).toBe(buyerEmail);
  });

  it("returns 401 UNAUTHORIZED when no access token is provided", async () => {
    const ev = await createEvent({ ticketsAvailable: 5 });

    const res = await request(app)
      .post(`/events/${ev.id}/tickets`)
      .send({ buyerEmail: validEmail });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("returns 404 EVENT_NOT_FOUND for a missing event", async () => {
    const res = await request(app)
      .post("/events/9999999/tickets")
      .set("Authorization", bearer(buyerToken));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("EVENT_NOT_FOUND");
  });

  it("returns 409 EVENT_SOLD_OUT when no tickets remain", async () => {
    const ev = await createEvent({ ticketsAvailable: 0, status: "sold_out" });

    const res = await request(app)
      .post(`/events/${ev.id}/tickets`)
      .set("Authorization", bearer(buyerToken));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("EVENT_SOLD_OUT");
  });

  it("returns 400 INVALID_ID for a non-integer id", async () => {
    const res = await request(app)
      .post("/events/abc/tickets")
      .set("Authorization", bearer(buyerToken));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_ID");
  });

  it("returns 400 INVALID_BUYER_EMAIL for a malformed email", async () => {
    const ev = await createEvent({ ticketsAvailable: 5 });

    const res = await request(app)
      .post(`/events/${ev.id}/tickets`)
      .set("Authorization", bearer(buyerToken))
      .send({ buyerEmail: "nope" });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_BUYER_EMAIL");
  });

  it("returns 400 INVALID_BODY when the JSON body is an array, not an object", async () => {
    const ev = await createEvent({ ticketsAvailable: 5 });

    const res = await request(app)
      .post(`/events/${ev.id}/tickets`)
      .set("Authorization", bearer(buyerToken))
      .set("Content-Type", "application/json")
      .send('["not","an","object"]');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_BODY");
  });

  it("never oversells when many buyers race for the last seats", async () => {
    const seats = 3;
    const buyers = 8;
    const ev = await createEvent({ ticketsAvailable: seats });

    // Fire all reservations "at once". Each opens a real transaction on the
    // shared PrismaClient; only the row lock (inside the DB) serializes them.
    const results = await Promise.all(
      Array.from({ length: buyers }, (_, i) =>
        request(app)
          .post(`/events/${ev.id}/tickets`)
          .set("Authorization", bearer(buyerToken))
          .send({ buyerEmail: `buyer${i}@example.com` }),
      ),
    );

    const created = results.filter((r) => r.status === 201);
    const soldOut = results.filter((r) => r.status === 409);
    const unexpected = results.filter(
      (r) => r.status !== 201 && r.status !== 409,
    );

    const final = await prisma.event.findUniqueOrThrow({ where: { id: ev.id } });
    const rows = await prisma.ticket.count({ where: { eventId: ev.id } });

    // Exactly `seats` buyers win, the rest are told it sold out...
    expect(created.length).toBe(seats);
    expect(soldOut.length).toBe(buyers - seats);
    expect(unexpected.length).toBe(0);
    // ...and the ground truth agrees: no negative/oversold availability, and
    // the ticket count matches the number of wins exactly.
    expect(final.ticketsAvailable).toBe(0);
    expect(rows).toBe(seats);
  });
});

describe("ticket history (GET /events/:id/tickets)", () => {
  afterAll(async () => {
    await resetFixtures();
  });

  // Separate describe block → needs its own session for the POSTs below.
  let buyerToken: string;
  beforeAll(async () => {
    const { email, password } = await createUser();
    buyerToken = (await loginAs(email, password)).accessToken;
  });

  it("lists reserved tickets newest-first with a count (200)", async () => {
    const ev = await createEvent({ ticketsAvailable: 10 });

    const first = await request(app)
      .post(`/events/${ev.id}/tickets`)
      .set("Authorization", bearer(buyerToken))
      .send({ buyerEmail: "alice@example.com" });
    const second = await request(app)
      .post(`/events/${ev.id}/tickets`)
      .set("Authorization", bearer(buyerToken))
      .send({ buyerEmail: "bob@example.com" });
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);

    const res = await request(app).get(`/events/${ev.id}/tickets`);
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);
    expect(res.body.data).toHaveLength(2);

    // Newest first: the later reservation (higher auto-increment id) leads.
    expect(res.body.data[0].id).toBe(second.body.data.ticket.id);
    expect(res.body.data[1].id).toBe(first.body.data.ticket.id);

    // Shape + ownership of the leading ticket.
    const newest = res.body.data[0];
    expect(newest.eventId).toBe(ev.id);
    expect(typeof newest.createdAt).toBe("string");
    expect(["alice@example.com", "bob@example.com"]).toContain(
      newest.buyerEmail,
    );
  });

  it("returns 200 with an empty list for an event with no tickets", async () => {
    const ev = await createEvent({ ticketsAvailable: 10 });
    const res = await request(app).get(`/events/${ev.id}/tickets`);
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(0);
    expect(res.body.data).toEqual([]);
  });

  it("returns 404 EVENT_NOT_FOUND for a missing event", async () => {
    const res = await request(app).get("/events/9999999/tickets");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("EVENT_NOT_FOUND");
  });

  it("returns 400 INVALID_ID for a non-integer id", async () => {
    const res = await request(app).get("/events/abc/tickets");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_ID");
  });
});