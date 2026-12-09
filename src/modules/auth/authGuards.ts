import { NextFunction, Request, Response } from "express";
import { Role } from "./authTypes";
import { verifyAccessToken } from "./authTokens";

/**
 * The RBAC guards — Express middleware that answers two questions:
 *   requireAuth()          → "who is this request from?"   (else 401)
 *   requireRole(...roles)  → "is that role allowed here?"  (else 403)
 *
 * Stack them in that order:
 *   router.get("/admin/users", requireAuth, requireRole("ADMIN"), handler)
 */

/** The subset of the authenticated user we attach to the request. */
interface AuthenticatedUser {
  id: number;
  email: string;
  role: Role;
}

declare global {
  // Merge `user` into Express's Request type so handlers get full typing.
  // (Standard TypeScript declaration merging — the `global` keyword is the
  // documented way to extend a module's types from within a module file.)
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

/** 401 — no (valid) access token was presented. */
function unauthorized(
  res: Response,
  message: string,
): Response {
  return res.status(401).json({ error: { code: "UNAUTHORIZED", message } });
}

/**
 * Verify the `Authorization: Bearer <accessToken>` header and attach the
 * resulting user to `req.user`. Verification is pure signature+expiry
 * checking (no DB hit), so this stays cheap even on hot routes.
 */
export function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    unauthorized(
      res,
      "Missing or malformed Authorization: Bearer <token> header",
    );
    return;
  }
  try {
    const payload = verifyAccessToken(header.slice("Bearer ".length));
    req.user = { id: payload.sub, email: payload.email, role: payload.role as Role };
    next();
  } catch {
    unauthorized(res, "Invalid or expired access token");
  }
}

/**
 * Build a guard that requires the authenticated user's role to be one of the
 * given roles (e.g. `requireRole("ADMIN")` or `requireRole("ORGANIZER", "ADMIN")`).
 * Must run AFTER requireAuth (an unauthenticated request gets 401, not 403).
 */
export function requireRole(...allowed: Role[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      unauthorized(res, "Authentication required");
      return;
    }
    if (!allowed.includes(req.user.role)) {
      res.status(403).json({
        error: {
          code: "FORBIDDEN",
          message: `This action requires one of the roles: ${allowed.join(", ")}`,
        },
      });
      return;
    }
    next();
  };
}