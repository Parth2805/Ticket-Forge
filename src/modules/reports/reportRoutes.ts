import { Request, Response, Router } from "express";
import { requireAuth, requireRole } from "../auth/authGuards";
import { EVENT_STATUSES, EventStatus } from "../events/eventTypes";
import { getEventsReport } from "./reportRepository";
import { ReportFilters } from "./reportTypes";

const router = Router();

/**
 * Reports module (Step 6) — read-only revenue & occupancy analytics.
 *
 * Two routes, one engine:
 *   GET /admin/reports/events      — ADMIN, over EVERY event
 *   GET /organizer/reports/events  — ORGANIZER, scoped to THEIR events
 *                                    (Event.organizerId = req.user.id)
 *
 * Both accept the same filters:
 *   ?status=on_sale|sold_out|scheduled   (400 INVALID_STATUS if illegal)
 *   ?from=<ISO date>&to=<ISO date>       inclusive date window on event.date
 *                                        (400 INVALID_DATE if unparseable,
 *                                         400 INVALID_DATE_RANGE if from > to)
 */

/**
 * Parse and validate ?status / ?from / ?to into a ReportFilters object.
 * Returns { filters } or { error: [status, body] } so the caller can answer
 * 400 with the right error code — validation is shared by BOTH routes so the
 * rules can never drift between the admin and the organizer surface.
 */
function parseFilters(
  query: Record<string, unknown>,
):
  | { filters: ReportFilters }
  | { error: { code: string; message: string } } {
  const { status, from, to } = query as {
    status?: unknown;
    from?: unknown;
    to?: unknown;
  };

  if (status !== undefined) {
    if (typeof status !== "string" || !(EVENT_STATUSES as readonly string[]).includes(status)) {
      return {
        error: {
          code: "INVALID_STATUS",
          message: `?status must be one of: ${EVENT_STATUSES.join(", ")}`,
        },
      };
    }
  }

  // Date bounds: accept any string that parses to a real date. We compare the
  // parsed Dates (not the strings) so "2026-09-18" and an RFC-3339 timestamp
  // both work.
  let fromDate: Date | undefined;
  let fromOk = true;
  if (from !== undefined) {
    if (typeof from !== "string" || !Number.isFinite(Date.parse(from))) {
      fromOk = false;
    } else {
      fromDate = new Date(from);
    }
  }
  let toDate: Date | undefined;
  let toOk = true;
  if (to !== undefined) {
    if (typeof to !== "string" || !Number.isFinite(Date.parse(to))) {
      toOk = false;
    } else {
      toDate = new Date(to);
    }
  }

  if (!fromOk) {
    return {
      error: { code: "INVALID_DATE", message: "?from must be a valid date" },
    };
  }
  if (!toOk) {
    return {
      error: { code: "INVALID_DATE", message: "?to must be a valid date" },
    };
  }
  if (fromDate !== undefined && toDate !== undefined && fromDate > toDate) {
    return {
      error: {
        code: "INVALID_DATE_RANGE",
        message: "?from must be on or before ?to",
      },
    };
  }

  return {
    filters: {
      status: status as EventStatus | undefined,
      from: fromDate,
      to: toDate,
    },
  };
}

/** Shared handler factory — only the RBAC chain and the scoping differ. */
function reportHandler(scopedToOrganizer: boolean) {
  return async (req: Request, res: Response) => {
    const parsed = parseFilters(req.query as Record<string, unknown>);
    if ("error" in parsed) {
      return res.status(400).json({ error: parsed.error });
    }
    try {
      const filters: ReportFilters = { ...parsed.filters };
      if (scopedToOrganizer) {
        // The requireRole("ORGANIZER") guard guarantees req.user is set —
        // scoping to the caller's own id means the SQL can never be talked
        // into reporting someone else's events.
        filters.organizerId = req.user!.id;
      }
      const report = await getEventsReport(filters);
      return res.status(200).json({ data: report });
    } catch {
      return res.status(500).json({
        error: { code: "INTERNAL_ERROR", message: "Failed to build report" },
      });
    }
  };
}

router.get(
  "/admin/reports/events",
  requireAuth,
  requireRole("ADMIN"),
  reportHandler(false),
);

router.get(
  "/organizer/reports/events",
  requireAuth,
  requireRole("ORGANIZER"),
  reportHandler(true),
);

export default router;
