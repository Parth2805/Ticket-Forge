import { Router } from "express";
import { requireAuth, requireRole } from "../auth/authGuards";
import { listUsers } from "../auth/authRepository";

const router = Router();

/**
 * Admin surface (Step 5). Every route here requires a valid session AND the
 * ADMIN role — the RBAC chain `requireAuth → requireRole("ADMIN")` is the
 * exact pattern future admin routes will copy.
 */

/**
 * GET /admin/users — list every user (admin only).
 *
 *   200 — ok (returns { data: [users], count })
 *   401 — missing/invalid access token
 *   403 — authenticated, but not ADMIN
 *   500 — unexpected failure
 */
router.get(
  "/users",
  requireAuth,
  requireRole("ADMIN"),
  async (_req, res) => {
    try {
      const users = await listUsers();
      return res.status(200).json({ data: users, count: users.length });
    } catch {
      return res.status(500).json({
        error: { code: "INTERNAL_ERROR", message: "Failed to list users" },
      });
    }
  },
);

export default router;