import { Router } from "express";
import {
  reserveTicket,
  listTicketsForEvent,
  EventNotFoundError,
  SoldOutError,
} from "./ticketRepository";
import { requireAuth } from "../auth/authGuards";

const router = Router();

// A deliberately small email check. (A production app would use a validator
// like zod/express-validator; this keeps the dependency surface minimal.)
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * POST /events/:id/tickets — reserve one ticket for an event.
 *
 * Requires authentication (Step 5): a valid
 * `Authorization: Bearer <accessToken>` header. When the body does not carry a
 * buyerEmail, the session user's own email is used — every reservation is
 * therefore attributable to a real account.
 *
 * Status codes:
 *   201 — reserved successfully (returns the Ticket)
 *   400 — bad :id, a non-object body, or an invalid buyerEmail
 *   401 — missing / invalid / expired access token
 *   404 — no such event
 *   409 — event is sold out
 *   500 — unexpected failure (database, etc.)
 */
router.post("/events/:id/tickets", requireAuth, async (req, res) => {
  // Validate :id (Express hands it to us as a string).
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({
      error: { code: "INVALID_ID", message: ":id must be a positive integer" },
    });
  }

  // The body is OPTIONAL, but if present it must be a JSON object, and if it
  // carries a buyerEmail that must be valid.
  const body: unknown = req.body;
  let buyerEmail: string | undefined;
  if (body !== undefined && body !== null) {
    if (typeof body !== "object" || Array.isArray(body)) {
      return res.status(400).json({
        error: { code: "INVALID_BODY", message: "Body must be a JSON object" },
      });
    }
    const candidate = body as { buyerEmail?: unknown };
    if (candidate.buyerEmail !== undefined) {
      if (
        typeof candidate.buyerEmail !== "string" ||
        !EMAIL_RE.test(candidate.buyerEmail)
      ) {
        return res.status(400).json({
          error: {
            code: "INVALID_BUYER_EMAIL",
            message: "buyerEmail must be a valid email address",
          },
        });
      }
      buyerEmail = candidate.buyerEmail;
    }
  }
  // Step 5: no explicit buyerEmail → attribute the ticket to the session
  // user (the guard above guarantees req.user is set here).
  if (buyerEmail === undefined) {
    buyerEmail = req.user!.email;
  }

  try {
    const result = await reserveTicket(id, buyerEmail);
    return res.status(201).json({
      data: {
        ticket: result.ticket,
        event: { id, ticketsAvailable: result.ticketsAvailable },
      },
    });
  } catch (err) {
    if (err instanceof EventNotFoundError) {
      return res.status(404).json({
        error: { code: "EVENT_NOT_FOUND", message: `No event with id ${id}` },
      });
    }
    if (err instanceof SoldOutError) {
      return res.status(409).json({
        error: { code: "EVENT_SOLD_OUT", message: `Event ${id} is sold out` },
      });
    }
    return res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "Failed to reserve ticket" },
    });
  }
});

/**
 * GET /events/:id/tickets — list every ticket reserved for an event (history).
 *
 * Status codes:
 *   200 — ok (returns the tickets, newest first; empty array if none reserved)
 *   400 — bad :id
 *   404 — no such event
 *   500 — unexpected failure (database, etc.)
 */
router.get("/events/:id/tickets", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({
      error: { code: "INVALID_ID", message: ":id must be a positive integer" },
    });
  }

  try {
    const tickets = await listTicketsForEvent(id);
    return res.status(200).json({ data: tickets, count: tickets.length });
  } catch (err) {
    if (err instanceof EventNotFoundError) {
      return res.status(404).json({
        error: { code: "EVENT_NOT_FOUND", message: `No event with id ${id}` },
      });
    }
    return res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "Failed to load tickets" },
    });
  }
});

export default router;