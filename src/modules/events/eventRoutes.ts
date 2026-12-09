import { Router } from "express";
import { getEventById, listEvents } from "./eventRepository";
import { EventStatus } from "./eventTypes";

const router = Router();

const VALID_STATUSES: EventStatus[] = ["on_sale", "sold_out", "scheduled"];

/**
 * The data layer (eventRepository) is now asynchronous because it talks to a
 * real database, so these handlers are `async` and `await` the calls.
 * Express 4 does NOT automatically catch errors thrown in an async handler,
 * so we wrap each database call in try/catch and return a consistent 500 —
 * keeping the same error shape as every other error in this API.
 */

/** GET /events — list all events, optionally filtered by ?status. */
router.get("/", async (req, res) => {
  // Query params arrive as string | string[] | undefined — validate.
  const statusParam = req.query.status;
  if (
    statusParam !== undefined &&
    (typeof statusParam !== "string" ||
      !VALID_STATUSES.includes(statusParam as EventStatus))
  ) {
    return res.status(400).json({
      error: {
        code: "INVALID_STATUS",
        message: "?status must be one of: on_sale, sold_out, scheduled",
      },
    });
  }

  try {
    const events = await listEvents(statusParam as EventStatus | undefined);
    return res.status(200).json({ data: events, count: events.length });
  } catch {
    return res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Failed to load events",
      },
    });
  }
});

/** GET /events/:id — fetch one event by id. */
router.get("/:id", async (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({
      error: {
        code: "INVALID_ID",
        message: ":id must be a positive integer",
      },
    });
  }

  try {
    const event = await getEventById(id);
    if (!event) {
      return res.status(404).json({
        error: {
          code: "EVENT_NOT_FOUND",
          message: `No event with id ${id}`,
        },
      });
    }
    return res.status(200).json({ data: event });
  } catch {
    return res.status(500).json({
      error: {
        code: "INTERNAL_ERROR",
        message: "Failed to load event",
      },
    });
  }
});

export default router;
