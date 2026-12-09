import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "./helpers";

/** No-database checks: liveness, the index, and the JSON 404 contract. */
describe("app-level routes", () => {
  it("GET /health reports ok", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
    expect(res.body.service).toBe("ticketforge-api");
  });

  it("GET / returns the API index", async () => {
    const res = await request(app).get("/");
    expect(res.status).toBe(200);
    expect(res.body.name).toBe("TicketForge API");
    expect(res.body.version).toBe("0.1.0");
    expect(res.body.health).toBe("/health");
    expect(res.body.events).toBe("/events");
    expect(res.body.reserveTicket).toBe("POST /events/:id/tickets");
    expect(res.body.ticketHistory).toBe("GET /events/:id/tickets");
  });

  it("returns a JSON 404 (not the default HTML) for unknown routes", async () => {
    const res = await request(app).get("/definitely/not/a/route");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    expect(res.body.error.message).toContain("/definitely/not/a/route");
  });
});