import { describe, it, expect, beforeAll, afterAll } from "vitest";
import request from "supertest";
import {
  app,
  createEvent,
  authedUser,
  bearer,
  resetFixtures,
} from "./helpers";

/**
 * GET /admin/reports/events and GET /organizer/reports/events (Step 6).
 *
 * Strategy: the ORGANIZER route is scoped to one user's events, and that user
 * is created fresh in this test process — so its result set is fully
 * DETERMINISTIC and we can assert exact numbers. The ADMIN route spans all
 * events (including fixtures from other test processes running in parallel),
 * so there we assert row-level correctness instead of global totals.
 */
describe("reports", () => {
  let orgToken: string;
  let orgId: number;
  let otherOrgToken: string;
  let adminToken: string;
  let attendeeToken: string;

  // Organizer "Org One" owns exactly two events:
  //   evA: 2026-09-18, capacity 100, 40 left,  $20  → 60 sold, $1200,  60%
  //   evB: 2026-10-02, capacity 50,  sold out, $10  → 50 sold,  $500, 100%
  let evA: { id: number };
  let evB: { id: number };
  // evC is UNOWNED (organizerId null) — it must never appear in an
  // organizer's report.
  let evC: { id: number };

  beforeAll(async () => {
    const org = await authedUser({ role: "ORGANIZER", name: "Org One" });
    orgToken = org.accessToken;
    orgId = org.user.id;

    const otherOrg = await authedUser({ role: "ORGANIZER", name: "Org Two" });
    otherOrgToken = otherOrg.accessToken;

    const admin = await authedUser({ role: "ADMIN", name: "Boss" });
    adminToken = admin.accessToken;

    const attendee = await authedUser({ name: "Guest" });
    attendeeToken = attendee.accessToken;

    evA = await createEvent({
      organizerId: orgId,
      title: "Org Show A",
      date: new Date("2026-09-18T20:00:00Z"),
      capacity: 100,
      ticketsAvailable: 40,
      price: 20,
      status: "on_sale",
    });
    evB = await createEvent({
      organizerId: orgId,
      title: "Org Show B",
      date: new Date("2026-10-02T19:00:00Z"),
      capacity: 50,
      ticketsAvailable: 0,
      price: 10,
      status: "sold_out",
    });
    evC = await createEvent({
      organizerId: null,
      title: "Unowned Gala",
      date: new Date("2026-11-11T18:30:00Z"),
      capacity: 100,
      ticketsAvailable: 100,
      price: 5,
      status: "scheduled",
    });
  });

  afterAll(async () => {
    await resetFixtures();
  });

  it("organizer report: only their events, ordered by date, with exact metrics", async () => {
    const res = await request(app)
      .get("/organizer/reports/events")
      .set("Authorization", bearer(orgToken));

    expect(res.status).toBe(200);
    const report = res.body.data;

    // Exact, deterministic shape.
    expect(report.window).toBeNull();
    expect(report.status).toBeNull();
    expect(typeof report.generatedAt).toBe("string");

    expect(report.events.map((e: { id: number }) => e.id)).toEqual([
      evA.id,
      evB.id,
    ]);
    expect(report.events.map((e: { id: number }) => e.id)).not.toContain(
      evC.id,
    );

    const [a, b] = report.events;
    expect(a).toMatchObject({
      id: evA.id,
      capacity: 100,
      price: 20,
      ticketsSold: 60,
      ticketsAvailable: 40,
      revenue: 1200,
      occupancyPct: 60,
      cumulativeRevenue: 1200, // first row = its own revenue
    });
    expect(b).toMatchObject({
      id: evB.id,
      ticketsSold: 50,
      revenue: 500,
      occupancyPct: 100,
      cumulativeRevenue: 1700, // window function: 1200 + 500
    });

    expect(report.totals).toEqual({
      events: 2,
      capacity: 150,
      ticketsSold: 110,
      ticketsAvailable: 40,
      revenue: 1700,
      occupancyPct: 73.33, // 110 / 150 * 100, rounded to 2 decimals
    });
  });

  it("organizer report: ?status filters to matching events", async () => {
    const res = await request(app)
      .get("/organizer/reports/events?status=sold_out")
      .set("Authorization", bearer(orgToken));

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe("sold_out");
    expect(res.body.data.events).toHaveLength(1);
    expect(res.body.data.events[0].id).toBe(evB.id);
    expect(res.body.data.totals.revenue).toBe(500);
  });

  it("organizer report: ?from & ?to restrict to the date window", async () => {
    // Window that only contains evB (2026-10-02).
    const res = await request(app)
      .get("/organizer/reports/events?from=2026-09-25&to=2026-10-31")
      .set("Authorization", bearer(orgToken));

    expect(res.status).toBe(200);
    expect(res.body.data.window).toEqual({
      from: new Date("2026-09-25").toISOString(),
      to: new Date("2026-10-31").toISOString(),
    });
    expect(res.body.data.events).toHaveLength(1);
    expect(res.body.data.events[0].id).toBe(evB.id);

    // A wide window catches both.
    const wide = await request(app)
      .get(
        "/organizer/reports/events?from=2026-01-01T00:00:00Z&to=2027-01-01T00:00:00Z",
      )
      .set("Authorization", bearer(orgToken));
    expect(wide.status).toBe(200);
    expect(wide.body.data.events.map((e: { id: number }) => e.id)).toEqual([
      evA.id,
      evB.id,
    ]);
  });

  it("organizer report: rejects bad filters with precise 400 codes", async () => {
    const badStatus = await request(app)
      .get("/organizer/reports/events?status=banana")
      .set("Authorization", bearer(orgToken));
    expect(badStatus.status).toBe(400);
    expect(badStatus.body.error.code).toBe("INVALID_STATUS");

    const badFrom = await request(app)
      .get("/organizer/reports/events?from=not-a-date")
      .set("Authorization", bearer(orgToken));
    expect(badFrom.status).toBe(400);
    expect(badFrom.body.error.code).toBe("INVALID_DATE");

    const badTo = await request(app)
      .get("/organizer/reports/events?to=garbage")
      .set("Authorization", bearer(orgToken));
    expect(badTo.status).toBe(400);
    expect(badTo.body.error.code).toBe("INVALID_DATE");

    const inverted = await request(app)
      .get("/organizer/reports/events?from=2026-12-01&to=2026-01-01")
      .set("Authorization", bearer(orgToken));
    expect(inverted.status).toBe(400);
    expect(inverted.body.error.code).toBe("INVALID_DATE_RANGE");
  });

  it("organizer report: an organizer with no events gets an empty report", async () => {
    const res = await request(app)
      .get("/organizer/reports/events")
      .set("Authorization", bearer(otherOrgToken));

    expect(res.status).toBe(200);
    expect(res.body.data.events).toEqual([]);
    expect(res.body.data.totals).toEqual({
      events: 0,
      capacity: 0,
      ticketsSold: 0,
      ticketsAvailable: 0,
      revenue: 0,
      occupancyPct: 0,
    });
  });

  it("admin report: covers every event with correct per-row metrics", async () => {
    const res = await request(app)
      .get("/admin/reports/events")
      .set("Authorization", bearer(adminToken));

    expect(res.status).toBe(200);
    const report = res.body.data;

    // The admin sees ALL events — including ones created by other test
    // processes running in parallel — so assert on OUR fixtures by id.
    const ids = report.events.map((e: { id: number }) => e.id);
    for (const fixture of [evA, evB, evC]) {
      expect(ids).toContain(fixture.id);
    }

    const rowFor = (id: number) =>
      report.events.find((e: { id: number }) => e.id === id);
    expect(rowFor(evA.id)).toMatchObject({
      ticketsSold: 60,
      revenue: 1200,
      occupancyPct: 60,
    });
    expect(rowFor(evB.id)).toMatchObject({
      ticketsSold: 50,
      revenue: 500,
      occupancyPct: 100,
    });
    // evC: free, nothing sold yet.
    expect(rowFor(evC.id)).toMatchObject({
      ticketsSold: 0,
      revenue: 0,
      occupancyPct: 0,
    });

    // Ordered by date, cumulative revenue never decreases, and totals are
    // the sum of the visible rows.
    const dates = report.events.map(
      (e: { date: string }) => new Date(e.date).getTime(),
    );
    expect([...dates].sort((x, y) => x - y)).toEqual(dates);

    const cumulative = report.events.map(
      (e: { cumulativeRevenue: number }) => e.cumulativeRevenue,
    );
    for (let i = 1; i < cumulative.length; i++) {
      expect(cumulative[i]).toBeGreaterThanOrEqual(cumulative[i - 1]);
    }

    const sum = (fn: (e: any) => number) =>
      report.events.reduce((acc: number, e: any) => acc + fn(e), 0);
    expect(report.totals.events).toBe(report.events.length);
    expect(report.totals.ticketsSold).toBe(sum((e) => e.ticketsSold));
    expect(report.totals.ticketsAvailable).toBe(
      sum((e) => e.ticketsAvailable),
    );
    expect(report.totals.revenue).toBe(sum((e) => e.revenue));
    expect(report.totals.capacity).toBe(sum((e) => e.capacity));
  });

  it("RBAC: reports require the right role — 401 unauthenticated, 403 wrong role", async () => {
    // No token at all → 401 on BOTH routes.
    for (const path of [
      "/admin/reports/events",
      "/organizer/reports/events",
    ]) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    }

    // ATTENDEE is not enough → 403 FORBIDDEN on both routes.
    const asAttendee = await request(app)
      .get("/admin/reports/events")
      .set("Authorization", bearer(attendeeToken));
    expect(asAttendee.status).toBe(403);
    expect(asAttendee.body.error.code).toBe("FORBIDDEN");

    const asAttendee2 = await request(app)
      .get("/organizer/reports/events")
      .set("Authorization", bearer(attendeeToken));
    expect(asAttendee2.status).toBe(403);

    // An ADMIN is not an ORGANIZER: the exact-role guard rejects them on the
    // organizer surface (they have their own, broader route instead).
    const adminOnOrgRoute = await request(app)
      .get("/organizer/reports/events")
      .set("Authorization", bearer(adminToken));
    expect(adminOnOrgRoute.status).toBe(403);

    // And an ORGANIZER cannot touch the admin surface.
    const orgOnAdminRoute = await request(app)
      .get("/admin/reports/events")
      .set("Authorization", bearer(orgToken));
    expect(orgOnAdminRoute.status).toBe(403);
  });

  it("exposes the new organizerId field on the public event shape", async () => {
    const res = await request(app).get(`/events/${evA.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.organizerId).toBe(orgId);

    const unowned = await request(app).get(`/events/${evC.id}`);
    expect(unowned.status).toBe(200);
    expect(unowned.body.data.organizerId).toBeNull();
  });

});
