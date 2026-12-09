import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "./helpers";
import { openApiSpec } from "../src/docs/openapi";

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
    expect(res.body.reserveTicket).toBe("POST /events/:id/tickets (requires auth)");
    expect(res.body.ticketHistory).toBe("GET /events/:id/tickets");
    expect(res.body.auth).toEqual({
      register: "POST /auth/register",
      login: "POST /auth/login",
      refresh: "POST /auth/refresh",
      logout: "POST /auth/logout",
      me: "GET /auth/me (requires auth)",
    });
    expect(res.body.admin).toEqual({ listUsers: "GET /admin/users (ADMIN only)" });
    expect(res.body.docs).toEqual({
      openApi: "GET /openapi.json (OpenAPI 3.0 spec)",
      swaggerUi: "GET /docs (interactive Swagger UI)",
    });
  });

  it("GET /openapi.json serves the OpenAPI 3 spec", async () => {
    const res = await request(app).get("/openapi.json");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("application/json");
    expect(res.body.openapi).toMatch(/^3\./);
    expect(res.body.info.title).toBe("TicketForge API");
    // Every shipped route is documented.
    const paths = Object.keys(res.body.paths);
    for (const p of [
      "/",
      "/health",
      "/events",
      "/events/{id}",
      "/events/{id}/tickets",
      "/auth/register",
      "/auth/login",
      "/auth/refresh",
      "/auth/logout",
      "/auth/me",
      "/admin/users",
      "/admin/reports/events",
      "/organizer/reports/events",
    ]) {
      expect(paths, `missing path ${p}`).toContain(p);
    }
    // Shared schemas + the bearer security scheme are present.
    const schemas = Object.keys(res.body.components.schemas);
    for (const s of ["Error", "Event", "Ticket", "User", "Session", "Report"]) {
      expect(schemas, `missing schema ${s}`).toContain(s);
    }
    expect(res.body.components.securitySchemes.bearerAuth.scheme).toBe("bearer");
  });

  it("GET /docs serves the Swagger UI (HTML)", async () => {
    // swagger-ui-express canonicalizes to the trailing-slash form:
    // GET /docs → 301 → /docs/ (browsers follow it transparently).
    const redirect = await request(app).get("/docs");
    expect(redirect.status).toBe(301);
    expect(redirect.headers.location).toBe("/docs/");

    const res = await request(app).get("/docs/");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/html");
    expect(res.text).toContain("swagger-ui");
  });

  it("the exported spec object and the served JSON are the same document", async () => {
    const res = await request(app).get("/openapi.json");
    expect(res.body).toEqual(openApiSpec);
  });

  it("returns a JSON 404 (not the default HTML) for unknown routes", async () => {
    const res = await request(app).get("/definitely/not/a/route");
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe("NOT_FOUND");
    expect(res.body.error.message).toContain("/definitely/not/a/route");
  });
});