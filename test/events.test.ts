import { describe, it, expect, afterAll } from "vitest";
import request from "supertest";
import { app, createEvent, resetFixtures } from "./helpers";

/** The GET /events and GET /events/:id contract (list, filter, single, errors). */
describe("events", () => {
  afterAll(async () => {
    await resetFixtures();
  });

  it("lists events as { data, count } and includes our fixtures", async () => {
    const a = await createEvent({ title: "Listed A" });
    const b = await createEvent({ title: "Listed B" });

    const res = await request(app).get("/events");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.count).toBe(res.body.data.length);

    const ids = res.body.data.map((e: { id: number }) => e.id);
    expect(ids).toContain(a.id);
    expect(ids).toContain(b.id);
  });

  it("filters by ?status", async () => {
    const scheduled = await createEvent({ status: "scheduled" });

    const res = await request(app).get("/events?status=scheduled");
    expect(res.status).toBe(200);
    expect(
      res.body.data.every((e: { status: string }) => e.status === "scheduled"),
    ).toBe(true);
    expect(res.body.data.map((e: { id: number }) => e.id)).toContain(
      scheduled.id,
    );
  });

  it("rejects an invalid ?status with 400 INVALID_STATUS", async () => {
    const res = await request(app).get("/events?status=banana");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_STATUS");
  });

  it("fetches one event by id and exposes the full shape", async () => {
    const ev = await createEvent({
      title: "Solo",
      venue: "Grand Hall",
      city: "Lisbon",
      ticketsAvailable: 7,
      price: 42,
      currency: "EUR",
    });

    const res = await request(app).get(`/events/${ev.id}`);
    expect(res.status).toBe(200);
    const data = res.body.data;
    expect(data.id).toBe(ev.id);
    expect(data.title).toBe("Solo");
    expect(data.venue).toBe("Grand Hall");
    expect(data.city).toBe("Lisbon");
    expect(data.ticketsAvailable).toBe(7);
    expect(data.price).toBe(42);
    expect(data.currency).toBe("EUR");
    expect(typeof data.date).toBe("string"); // served as an ISO string
  });

  it("returns 404 EVENT_NOT_FOUND for a missing event", async () => {
    const res = await request(app).get("/events/9999999");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("EVENT_NOT_FOUND");
  });

  it("returns 400 INVALID_ID for a non-integer id", async () => {
    const res = await request(app).get("/events/abc");
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_ID");
  });
});