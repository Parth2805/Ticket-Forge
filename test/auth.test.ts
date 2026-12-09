import { describe, it, expect, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import request from "supertest";
import {
  app,
  createUser,
  loginAs,
  authedUser,
  bearer,
  trackUserEmail,
  createEvent,
  resetFixtures,
} from "./helpers";

/**
 * Step 5 — auth and RBAC, exercised end-to-end: real HTTP (supertest) →
 * guards → repository → bcrypt/JWT → Postgres via the shared PrismaClient.
 */
describe("auth & RBAC", () => {
  afterAll(async () => {
    await resetFixtures();
  });

  describe("POST /auth/register", () => {
    it("creates an ATTENDEE account and returns a full session (201)", async () => {
      // Random email → idempotent across runs + safe in parallel.
      const email = `new-${randomUUID()}@example.com`;
      const res = await request(app)
        .post("/auth/register")
        .send({ email, password: "correct-horse-99" });

      expect(res.status).toBe(201);
      trackUserEmail(email); // register bypasses createUser → track manually
      expect(res.body.user.role).toBe("ATTENDEE");
      expect(res.body.user.email).toBe(email);
      expect(res.body.user.passwordHash).toBeUndefined();
      expect(typeof res.body.accessToken).toBe("string");
      expect(typeof res.body.refreshToken).toBe("string");
    });

    it("rejects a duplicate email (409 EMAIL_TAKEN)", async () => {
      await request(app)
        .post("/auth/register")
        .send({ email: "dupe@example.com", password: "password123" });

      const res = await request(app)
        .post("/auth/register")
        .send({ email: "dupe@example.com", password: "password123" });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe("EMAIL_TAKEN");
    });

    it("rejects a weak password (400 WEAK_PASSWORD)", async () => {
      const res = await request(app)
        .post("/auth/register")
        .send({ email: "weak@example.com", password: "short" });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("WEAK_PASSWORD");
    });

    it("rejects an invalid email (400 INVALID_EMAIL)", async () => {
      const res = await request(app)
        .post("/auth/register")
        .send({ email: "not-an-email", password: "password123" });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_EMAIL");
    });
  });

  describe("POST /auth/login", () => {
    it("returns a session for valid credentials (200)", async () => {
      const { email, password } = await createUser({ email: "login@example.com" });

      const res = await request(app)
        .post("/auth/login")
        .send({ email, password });

      expect(res.status).toBe(200);
      expect(res.body.user.email).toBe(email);
      expect(typeof res.body.accessToken).toBe("string");
      expect(typeof res.body.refreshToken).toBe("string");
    });

    it("rejects a wrong password (401 INVALID_CREDENTIALS)", async () => {
      const { email } = await createUser();

      const res = await request(app)
        .post("/auth/login")
        .send({ email, password: "wrong-password" });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    });

    it("rejects an unknown email with the SAME error (no user-enumeration leak)", async () => {
      const res = await request(app)
        .post("/auth/login")
        .send({ email: "ghost@example.com", password: "password123" });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("INVALID_CREDENTIALS");
    });
  });

  describe("GET /auth/me", () => {
    it("returns the current user with a valid token (200)", async () => {
      const session = await authedUser();

      const res = await request(app)
        .get("/auth/me")
        .set("Authorization", bearer(session.accessToken));

      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        email: session.user.email,
        role: "ATTENDEE",
      });
    });

    it("returns 401 UNAUTHORIZED without a token", async () => {
      const res = await request(app).get("/auth/me");
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    });

    it("returns 401 UNAUTHORIZED for a garbage token", async () => {
      const res = await request(app)
        .get("/auth/me")
        .set("Authorization", "Bearer not.a.jwt");
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    });
  });

  describe("POST /auth/refresh (rotation + reuse detection)", () => {
    it("issues a NEW pair and retires the old refresh token (200)", async () => {
      const session = await authedUser();

      const res = await request(app)
        .post("/auth/refresh")
        .send({ refreshToken: session.refreshToken });

      expect(res.status).toBe(200);
      expect(res.body.refreshToken).not.toBe(session.refreshToken);
      expect(typeof res.body.accessToken).toBe("string");
    });

    it("rejects reuse of a rotated token AND kills the whole family (401)", async () => {
      const session = await authedUser();

      // Rotate once — the original token is now retired.
      const r1 = await request(app)
        .post("/auth/refresh")
        .send({ refreshToken: session.refreshToken });
      expect(r1.status).toBe(200);
      const rotated = r1.body.refreshToken;

      // Replaying the OLD token after the fact → 401...
      const reuse = await request(app)
        .post("/auth/refresh")
        .send({ refreshToken: session.refreshToken });
      expect(reuse.status).toBe(401);
      expect(reuse.body.error.code).toBe("INVALID_REFRESH_TOKEN");

      // ...and the CURRENT token is revoked too (family kill: a stolen old
      // token can't be replayed to keep a hijacked session alive).
      const current = await request(app)
        .post("/auth/refresh")
        .send({ refreshToken: rotated });
      expect(current.status).toBe(401);
    });

    it("rejects a nonsense token (401)", async () => {
      const res = await request(app)
        .post("/auth/refresh")
        .send({ refreshToken: "definitely-not-real" });
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("INVALID_REFRESH_TOKEN");
    });
  });

  describe("POST /auth/logout", () => {
    it("revokes the refresh token — a later refresh fails (200 then 401)", async () => {
      const session = await authedUser();

      const res = await request(app)
        .post("/auth/logout")
        .send({ refreshToken: session.refreshToken });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);

      const later = await request(app)
        .post("/auth/refresh")
        .send({ refreshToken: session.refreshToken });
      expect(later.status).toBe(401);
    });

    it("is idempotent (200 again on the same token)", async () => {
      const session = await authedUser();
      await request(app)
        .post("/auth/logout")
        .send({ refreshToken: session.refreshToken });

      const res = await request(app)
        .post("/auth/logout")
        .send({ refreshToken: session.refreshToken });
      expect(res.status).toBe(200);
      expect(res.body.ok).toBe(true);
    });
  });

  describe("RBAC on GET /admin/users", () => {
    it("returns the user list for an ADMIN (200, no passwordHash ever)", async () => {
      const creds = await createUser({
        email: "rbac-admin@example.com",
        role: "ADMIN",
      });
      const session = await loginAs(creds.email, creds.password);

      const res = await request(app)
        .get("/admin/users")
        .set("Authorization", bearer(session.accessToken));

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      const me = res.body.data.find((u: any) => u.email === creds.email);
      expect(me).toBeDefined();
      expect(me.role).toBe("ADMIN");
      expect(me.passwordHash).toBeUndefined();
    });

    it("returns 403 FORBIDDEN for a valid ATTENDEE", async () => {
      const session = await authedUser({ role: "ATTENDEE" });

      const res = await request(app)
        .get("/admin/users")
        .set("Authorization", bearer(session.accessToken));

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    });

    it("returns 401 UNAUTHORIZED without a token", async () => {
      const res = await request(app).get("/admin/users");
      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    });
  });

  describe("reservation now requires auth", () => {
    it("rejects an unauthenticated reservation (401)", async () => {
      const ev = await createEvent({ ticketsAvailable: 5 });

      const res = await request(app)
        .post(`/events/${ev.id}/tickets`)
        .send({ buyerEmail: "buyer@example.com" });

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    });

    it("still reserves fine for a logged-in user (201)", async () => {
      const ev = await createEvent({ ticketsAvailable: 5 });
      const session = await authedUser();

      const res = await request(app)
        .post(`/events/${ev.id}/tickets`)
        .set("Authorization", bearer(session.accessToken));

      expect(res.status).toBe(201);
      // No buyerEmail in the body → attributed to the session user.
      expect(res.body.data.ticket.buyerEmail).toBe(session.user.email);
    });
  });
});