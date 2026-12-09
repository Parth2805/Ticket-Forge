import express, { Request, Response } from "express";
import swaggerUi from "swagger-ui-express";
import eventRoutes from "./modules/events/eventRoutes";
import ticketRoutes from "./modules/tickets/ticketRoutes";
import authRoutes from "./modules/auth/authRoutes";
import adminRoutes from "./modules/admin/adminRoutes";
import reportRoutes from "./modules/reports/reportRoutes";
import { openApiSpec } from "./docs/openapi";

/**
 * createApp builds the Express application WITHOUT opening a network port.
 *
 * Why split this from "server.ts"? Because keeping the app logic separate
 * from "start listening" means we can import createApp() in tests and exercise
 * every route without actually binding a port. This is a pattern we will rely
 * on heavily in the testing step.
 */
export function createApp() {
  const app = express();

  // Parse JSON request bodies. (Form/data parsing can be added later as needed.)
  app.use(express.json());

  // A tiny bit of request logging. We will replace this with a more
  // structured logger once we add middleware in later steps.
  app.use((req, _res, next) => {
    console.log(`${new Date().toISOString()} ${req.method} ${req.originalUrl}`);
    next();
  });

  // Health check — the first real route. Proves the server is alive and
  // speaking JSON. (Ops tooling and load balancers usually depend on this.)
  app.get("/health", (_req: Request, res: Response) => {
    res.status(200).json({
      status: "ok",
      service: "ticketforge-api",
      timestamp: new Date().toISOString(),
    });
  });

  // Root index — a friendly, machine-readable map of the API.
  app.get("/", (_req: Request, res: Response) => {
    res.status(200).json({
      name: "TicketForge API",
      version: "0.1.0",
      health: "/health",
      events: "/events",
      reserveTicket: "POST /events/:id/tickets (requires auth)",
      ticketHistory: "GET /events/:id/tickets",
      auth: {
        register: "POST /auth/register",
        login: "POST /auth/login",
        refresh: "POST /auth/refresh",
        logout: "POST /auth/logout",
        me: "GET /auth/me (requires auth)",
      },
      admin: {
        listUsers: "GET /admin/users (ADMIN only)",
      },
      reports: {
        admin: "GET /admin/reports/events (ADMIN only)",
        organizer: "GET /organizer/reports/events (ORGANIZER only, their events)",
      },
      docs: {
        openApi: "GET /openapi.json (OpenAPI 3.0 spec)",
        swaggerUi: "GET /docs (interactive Swagger UI)",
      },
    });
  });

  // Mount the Events resource (see src/modules/events/). Every route on that
  // router is served under /events — e.g. GET /events and GET /events/:id.
  app.use("/events", eventRoutes);

  // Mount the Tickets module (see src/modules/tickets/). It serves the
  // sub-resource POST /events/:id/tickets. It is mounted at the app root (not
  // under /events/:id) because a router's mount path can't cleanly forward a
  // :id param to the route — so the full path lives on the route itself.
  app.use(ticketRoutes);

  // Auth (Step 5) — register / login / refresh / logout / me.
  app.use("/auth", authRoutes);

  // Admin (Step 5) — RBAC-protected surface (requires the ADMIN role).
  app.use("/admin", adminRoutes);

  // Reports (Step 6) — revenue & occupancy analytics. Mounted at the root
  // (like the tickets module) because the two routes live under /admin and
  // /organizer respectively.
  app.use(reportRoutes);

  // API documentation (Step 7) — the hand-written OpenAPI 3 spec (see
  // src/docs/openapi.ts) served two ways: raw JSON for consumers/codegen and
  // Swagger UI for humans. MUST be registered before the 404 handler below.
  app.get("/openapi.json", (_req: Request, res: Response) => {
    res.status(200).json(openApiSpec);
  });
  app.use(
    "/docs",
    swaggerUi.serve,
    swaggerUi.setup(openApiSpec, { customSiteTitle: "TicketForge API" }),
  );

  // 404 handler for anything that matched no route above.
  // We always return JSON with a consistent error shape so API consumers
  // can rely on one structure for every error.
  app.use((req, res) => {
    res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: `Route ${req.method} ${req.path} not found`,
      },
    });
  });

  return app;
}