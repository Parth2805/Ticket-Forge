import { Router } from "express";
import { getEventById, listEvents } from "./eventRepository";
import { EventStatus } from "./eventTypes";

const router = Router();

const VALID_STATUSES: EventStatus[] = ["on_sale", "sold_out", "scheduled"];

/**
 * GET /events
 * List all events.
 *
 * Optional query param:  ?status=on_sale | sold_out | scheduled
 *   - 200 with { data, count }
 *   - 400 if ?status is present but not a valid value
 */
router.get("/", (req, res) => {
  // Query params always arrive as string | string[] | undefined — validate.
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

  const events = listEvents(statusParam as EventStatus | undefined);
  return res.status(200).json({ data: events, count: events.length });
});

/**
 * GET /events/:id
 * Fetch one event by id.
 *
 *   - 200 with { data } when found
 *   - 400 when :id is not a positive integer
 *   - 404 when no event has that id
 */
router.get("/:id", (req, res) => {
  const id = Number(req.params.id);

  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({
      error: {
        code: "INVALID_ID",
        message: ":id must be a positive integer",
      },
    });
  }

  const event = getEventById(id);
  if (!event) {
    return res.status(404).json({
      error: {
        code: "EVENT_NOT_FOUND",
        message: `No event with id ${id}`,
      },
    });
  }

  return res.status(200).json({ data: event });
});

export default router;
