/**
 * OpenAPI 3.0 specification for the TicketForge API (Step 7).
 *
 * Why a hand-written spec instead of a decorator library?
 * - Zero extra runtime dependencies (only `swagger-ui-express` serves it).
 * - The spec is a plain data object: the ONE source of truth for "what the
 *   API looks like", reviewed like code, with no reflection magic.
 * - This project intentionally keeps a small, explicit dependency surface.
 *
 * Served from `src/app.ts`:
 *   GET /openapi.json  — the raw spec (consumers, codegen, tests)
 *   GET /docs          — Swagger UI (interactive, human-readable)
 */
export const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "TicketForge API",
    version: "0.1.0",
    description:
      "A RESTful event & ticketing API: events, safe ticket reservation " +
      "(no overselling), auth + RBAC, and revenue/occupancy reports. " +
      "Built step by step — see the repository README for the journey.",
  },
  servers: [{ url: "http://localhost:3000" }],
  tags: [
    { name: "app", description: "Liveness & API map" },
    { name: "events", description: "Event catalogue (read-only)" },
    { name: "tickets", description: "Ticket reservation & history" },
    { name: "auth", description: "Accounts, sessions, refresh tokens" },
    { name: "admin", description: "ADMIN-only surface" },
    { name: "reports", description: "Revenue & occupancy analytics (Step 6)" },
  ],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
        description:
          "Short-lived JWT access token (15 min). Obtain one via " +
          "POST /auth/login or POST /auth/register.",
      },
    },
    schemas: {
      Error: {
        type: "object",
        required: ["error"],
        properties: {
          error: {
            type: "object",
            required: ["code", "message"],
            properties: {
              code: { type: "string", example: "EVENT_NOT_FOUND" },
              message: { type: "string", example: "No event with id 42" },
            },
          },
        },
      },
      Event: {
        type: "object",
        required: [
          "id", "title", "description", "venue", "city", "date",
          "capacity", "ticketsAvailable", "price", "currency", "status",
          "organizerId",
        ],
        properties: {
          id: { type: "integer", example: 1 },
          title: { type: "string", example: "Sunset Jazz Night" },
          description: { type: "string" },
          venue: { type: "string", example: "Harbor Hall" },
          city: { type: "string", example: "Portsmouth" },
          date: {
            type: "string",
            format: "date-time",
            example: "2026-09-18T20:00:00.000Z",
          },
          capacity: { type: "integer", example: 200 },
          ticketsAvailable: { type: "integer", example: 40 },
          price: {
            type: "integer",
            description: "Whole units of `currency` (0 = free).",
            example: 15,
          },
          currency: { type: "string", example: "USD" },
          status: {
            type: "string",
            enum: ["on_sale", "sold_out", "scheduled"],
          },
          organizerId: {
            type: "integer",
            nullable: true,
            description: "Owning organizer account, or null if unowned.",
            example: 7,
          },
        },
      },
      Ticket: {
        type: "object",
        required: ["id", "eventId", "buyerEmail", "createdAt"],
        properties: {
          id: { type: "integer", example: 11 },
          eventId: { type: "integer", example: 1 },
          buyerEmail: { type: "string", example: "buyer@example.com" },
          createdAt: {
            type: "string",
            format: "date-time",
            example: "2026-12-09T21:00:00.000Z",
          },
        },
      },
      User: {
        type: "object",
        required: ["id", "email", "role", "createdAt"],
        properties: {
          id: { type: "integer", example: 3 },
          email: { type: "string", format: "email", example: "admin@ticketforge.dev" },
          name: { type: "string", nullable: true, example: null },
          role: { type: "string", enum: ["ATTENDEE", "ORGANIZER", "ADMIN"] },
          createdAt: {
            type: "string",
            format: "date-time",
            example: "2026-12-09T21:00:00.000Z",
          },
        },
      },
      Session: {
        type: "object",
        required: ["user", "accessToken", "refreshToken"],
        properties: {
          user: { $ref: "#/components/schemas/User" },
          accessToken: {
            type: "string",
            description:
              "JWT, 15-minute lifetime. Send as `Authorization: Bearer <token>`.",
          },
          refreshToken: {
            type: "string",
            description:
              "Opaque, single-use, 7-day lifetime. Use only on POST /auth/refresh " +
              "(it is retired on use; reusing it revokes the whole token family).",
          },
        },
      },
      ReserveResult: {
        type: "object",
        required: ["ticket", "event"],
        properties: {
          ticket: { $ref: "#/components/schemas/Ticket" },
          event: {
            type: "object",
            required: ["id", "ticketsAvailable"],
            properties: {
              id: { type: "integer" },
              ticketsAvailable: {
                type: "integer",
                description: "After the reservation.",
              },
            },
          },
        },
      },
      ReportEvent: {
        type: "object",
        required: [
          "id", "title", "venue", "city", "date", "capacity", "price",
          "currency", "status", "ticketsSold", "ticketsAvailable",
          "revenue", "occupancyPct", "cumulativeRevenue",
        ],
        properties: {
          id: { type: "integer" },
          title: { type: "string" },
          venue: { type: "string" },
          city: { type: "string" },
          date: { type: "string", format: "date-time" },
          capacity: { type: "integer" },
          price: { type: "integer" },
          currency: { type: "string" },
          status: { type: "string", enum: ["on_sale", "sold_out", "scheduled"] },
          ticketsSold: {
            type: "integer",
            description: "Derived: capacity − ticketsAvailable.",
          },
          ticketsAvailable: { type: "integer" },
          revenue: { type: "integer", description: "ticketsSold × price." },
          occupancyPct: {
            type: "number",
            description: "ticketsSold / capacity × 100, rounded to 2 decimals.",
            example: 73.33,
          },
          cumulativeRevenue: {
            type: "integer",
            description:
              "Running total of revenue across the result set in report order " +
              "(Postgres window function).",
          },
        },
      },
      Report: {
        type: "object",
        required: ["generatedAt", "window", "status", "events", "totals"],
        properties: {
          generatedAt: { type: "string", format: "date-time" },
          window: {
            type: "object",
            nullable: true,
            description: "The applied ?from/?to window, or null when unfiltered.",
            properties: {
              from: { type: "string", format: "date-time" },
              to: { type: "string", format: "date-time" },
            },
          },
          status: {
            type: "string",
            nullable: true,
            enum: ["on_sale", "sold_out", "scheduled", null],
          },
          events: {
            type: "array",
            items: { $ref: "#/components/schemas/ReportEvent" },
          },
          totals: {
            type: "object",
            required: [
              "events", "capacity", "ticketsSold", "ticketsAvailable",
              "revenue", "occupancyPct",
            ],
            properties: {
              events: { type: "integer", description: "Events in the report." },
              capacity: { type: "integer" },
              ticketsSold: { type: "integer" },
              ticketsAvailable: { type: "integer" },
              revenue: { type: "integer" },
              occupancyPct: { type: "number", example: 73.33 },
            },
          },
        },
      },
    },
  },
  paths: {
    "/": {
      get: {
        tags: ["app"],
        summary: "API index",
        operationId: "getIndex",
        security: [],
        responses: {
          "200": {
            description: "A machine-readable map of the API surface.",
            content: { "application/json": { schema: { type: "object" } } },
          },
        },
      },
    },
    "/health": {
      get: {
        tags: ["app"],
        summary: "Health check",
        operationId: "getHealth",
        security: [],
        responses: {
          "200": {
            description: "Service is alive.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: {
                    status: { type: "string", example: "ok" },
                    service: { type: "string", example: "ticketforge-api" },
                    timestamp: { type: "string", format: "date-time" },
                  },
                },
              },
            },
          },
        },
      },
    },
    "/openapi.json": {
      get: {
        tags: ["app"],
        summary: "OpenAPI 3.0 spec (this document)",
        operationId: "getOpenApi",
        security: [],
        responses: {
          "200": {
            description: "The OpenAPI specification as JSON.",
            content: { "application/json": { schema: { type: "object" } } },
          },
        },
      },
    },
    "/events": {
      get: {
        tags: ["events"],
        summary: "List events",
        operationId: "listEvents",
        security: [],
        parameters: [
          {
            name: "status",
            in: "query",
            required: false,
            schema: { type: "string", enum: ["on_sale", "sold_out", "scheduled"] },
            description: "Filter by event status.",
          },
        ],
        responses: {
          "200": {
            description: "All (or filtered) events.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data", "count"],
                  properties: {
                    data: {
                      type: "array",
                      items: { $ref: "#/components/schemas/Event" },
                    },
                    count: { type: "integer" },
                  },
                },
              },
            },
          },
          "400": {
            description: "Illegal ?status value (`INVALID_STATUS`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
    "/events/{id}": {
      get: {
        tags: ["events"],
        summary: "Get one event",
        operationId: "getEvent",
        security: [],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer", minimum: 1 },
          },
        ],
        responses: {
          "200": {
            description: "The event.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data"],
                  properties: { data: { $ref: "#/components/schemas/Event" } },
                },
              },
            },
          },
          "400": {
            description: "Non-integer / non-positive :id (`INVALID_ID`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "404": {
            description: "No such event (`EVENT_NOT_FOUND`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
    "/events/{id}/tickets": {
      post: {
        tags: ["tickets"],
        summary: "Reserve a ticket (transactional, no overselling)",
        description:
          "Requires a valid access token. Omit `buyerEmail` to attribute the " +
          "ticket to the session user.",
        operationId: "reserveTicket",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer", minimum: 1 },
          },
        ],
        requestBody: {
          required: false,
          content: {
            "application/json": {
              schema: {
                type: "object",
                properties: {
                  buyerEmail: { type: "string", format: "email" },
                },
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Reserved.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data"],
                  properties: {
                    data: { $ref: "#/components/schemas/ReserveResult" },
                  },
                },
              },
            },
          },
          "400": {
            description:
              "Bad :id / body / buyerEmail (`INVALID_ID`, `INVALID_BODY`, `INVALID_BUYER_EMAIL`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "401": {
            description: "Missing or invalid access token (`UNAUTHORIZED`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "404": {
            description: "No such event (`EVENT_NOT_FOUND`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "409": {
            description: "Event is sold out (`EVENT_SOLD_OUT`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
      get: {
        tags: ["tickets"],
        summary: "List reserved tickets (newest first)",
        operationId: "listTickets",
        security: [],
        parameters: [
          {
            name: "id",
            in: "path",
            required: true,
            schema: { type: "integer", minimum: 1 },
          },
        ],
        responses: {
          "200": {
            description: "The event's tickets (empty array if none).",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data", "count"],
                  properties: {
                    data: {
                      type: "array",
                      items: { $ref: "#/components/schemas/Ticket" },
                    },
                    count: { type: "integer" },
                  },
                },
              },
            },
          },
          "400": {
            description: "Bad :id (`INVALID_ID`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "404": {
            description: "No such event (`EVENT_NOT_FOUND`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
    "/auth/register": {
      post: {
        tags: ["auth"],
        summary: "Create an account (always ATTENDEE role)",
        operationId: "register",
        security: [],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string", minLength: 8 },
                },
              },
            },
          },
        },
        responses: {
          "201": {
            description: "Account created; full session returned.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Session" },
              },
            },
          },
          "400": {
            description:
              "Weak password / bad email (`WEAK_PASSWORD`, `INVALID_EMAIL`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "409": {
            description: "Email already registered (`EMAIL_TAKEN`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
    "/auth/login": {
      post: {
        tags: ["auth"],
        summary:
          "Log in (the same 401 body for unknown email and wrong password)",
        operationId: "login",
        security: [],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["email", "password"],
                properties: {
                  email: { type: "string", format: "email" },
                  password: { type: "string" },
                },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "Full session.",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Session" },
              },
            },
          },
          "400": {
            description:
              "Missing/invalid fields (`INVALID_EMAIL`, `INVALID_PASSWORD`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "401": {
            description: "Bad credentials (`INVALID_CREDENTIALS`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
    "/auth/refresh": {
      post: {
        tags: ["auth"],
        summary: "Rotate a refresh token into a fresh session",
        description:
          "The refresh token you send is retired (single-use). Replaying a " +
          "retired token revokes the whole token family.",
        operationId: "refresh",
        security: [],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["refreshToken"],
                properties: { refreshToken: { type: "string" } },
              },
            },
          },
        },
        responses: {
          "200": {
            description: "A NEW session pair (old refresh token retired).",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/Session" },
              },
            },
          },
          "400": {
            description: "Missing refreshToken (`INVALID_REFRESH_TOKEN`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "401": {
            description:
              "Unknown, expired, or already-used token (`INVALID_REFRESH_TOKEN`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
    "/auth/logout": {
      post: {
        tags: ["auth"],
        summary: "Revoke a refresh token (idempotent)",
        operationId: "logout",
        security: [],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: ["refreshToken"],
                properties: { refreshToken: { type: "string" } },
              },
            },
          },
        },
        responses: {
          "200": {
            description:
              "Revoked — also 200 for unknown/already-revoked tokens.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { ok: { type: "boolean", example: true } },
                },
              },
            },
          },
          "400": {
            description: "Missing refreshToken (`INVALID_REFRESH_TOKEN`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
    "/auth/me": {
      get: {
        tags: ["auth"],
        summary: "Who am I?",
        operationId: "getMe",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": {
            description: "The session user (never includes a password hash).",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data"],
                  properties: {
                    data: {
                      type: "object",
                      required: ["id", "email", "role"],
                      properties: {
                        id: { type: "integer" },
                        email: { type: "string", format: "email" },
                        role: {
                          type: "string",
                          enum: ["ATTENDEE", "ORGANIZER", "ADMIN"],
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          "401": {
            description: "Missing/invalid access token (`UNAUTHORIZED`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
    "/admin/users": {
      get: {
        tags: ["admin"],
        summary: "List all users (ADMIN only)",
        operationId: "listUsers",
        security: [{ bearerAuth: [] }],
        responses: {
          "200": {
            description:
              "All users (`passwordHash` is never included in any response).",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data", "count"],
                  properties: {
                    data: {
                      type: "array",
                      items: { $ref: "#/components/schemas/User" },
                    },
                    count: { type: "integer" },
                  },
                },
              },
            },
          },
          "401": {
            description: "Missing/invalid access token (`UNAUTHORIZED`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "403": {
            description: "Authenticated, but not ADMIN (`FORBIDDEN`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
    "/admin/reports/events": {
      get: {
        tags: ["reports"],
        summary: "Revenue & occupancy report — ALL events (ADMIN only)",
        operationId: "adminReport",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "status",
            in: "query",
            required: false,
            schema: { type: "string", enum: ["on_sale", "sold_out", "scheduled"] },
          },
          {
            name: "from",
            in: "query",
            required: false,
            schema: { type: "string", example: "2026-09-01" },
            description: "Inclusive lower bound on event.date (any parseable date).",
          },
          {
            name: "to",
            in: "query",
            required: false,
            schema: { type: "string", example: "2026-12-31" },
            description: "Inclusive upper bound on event.date.",
          },
        ],
        responses: {
          "200": {
            description:
              "The report: rows sorted by date, each with a running revenue total, plus `totals`.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data"],
                  properties: { data: { $ref: "#/components/schemas/Report" } },
                },
              },
            },
          },
          "400": {
            description:
              "Bad filters (`INVALID_STATUS`, `INVALID_DATE`, `INVALID_DATE_RANGE`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "401": {
            description: "Missing/invalid access token (`UNAUTHORIZED`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "403": {
            description: "Authenticated, but not ADMIN (`FORBIDDEN`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
    "/organizer/reports/events": {
      get: {
        tags: ["reports"],
        summary:
          "Revenue & occupancy report — ONLY the caller's own events (ORGANIZER only)",
        description:
          "Scoping happens in the data layer (`WHERE organizerId = <caller>`): " +
          "other people's events never appear in the rows, counts, or totals.",
        operationId: "organizerReport",
        security: [{ bearerAuth: [] }],
        parameters: [
          {
            name: "status",
            in: "query",
            required: false,
            schema: { type: "string", enum: ["on_sale", "sold_out", "scheduled"] },
          },
          {
            name: "from",
            in: "query",
            required: false,
            schema: { type: "string", example: "2026-09-01" },
            description: "Inclusive lower bound on event.date (any parseable date).",
          },
          {
            name: "to",
            in: "query",
            required: false,
            schema: { type: "string", example: "2026-12-31" },
            description: "Inclusive upper bound on event.date.",
          },
        ],
        responses: {
          "200": {
            description: "The report, scoped to the caller's events.",
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["data"],
                  properties: { data: { $ref: "#/components/schemas/Report" } },
                },
              },
            },
          },
          "400": {
            description:
              "Bad filters (`INVALID_STATUS`, `INVALID_DATE`, `INVALID_DATE_RANGE`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "401": {
            description: "Missing/invalid access token (`UNAUTHORIZED`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "403": {
            description: "Authenticated, but not ORGANIZER (`FORBIDDEN`).",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
          "500": {
            description: "Unexpected failure.",
            content: {
              "application/json": { schema: { $ref: "#/components/schemas/Error" } },
            },
          },
        },
      },
    },
  },
};