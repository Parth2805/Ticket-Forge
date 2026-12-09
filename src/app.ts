import express, { Request, Response } from "express";
import eventRoutes from "./modules/events/eventRoutes";
import ticketRoutes from "./modules/tickets/ticketRoutes";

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
      reserveTicket: "POST /events/:id/tickets",
      ticketHistory: "GET /events/:id/tickets",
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