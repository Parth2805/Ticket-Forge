import { Router } from "express";
import { login, logout, refresh, registerUser } from "./authRepository";
import {
  DuplicateEmailError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
} from "./authTypes";
import { requireAuth } from "./authGuards";

const router = Router();

// The same deliberately small email check used by the tickets module.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

/**
 * POST /auth/register — create a new account and start its session.
 *
 *   201 — created (returns { user, accessToken, refreshToken })
 *   400 — bad/missing email, weak password, or non-object body
 *   409 — email already taken
 *   500 — unexpected failure
 */
router.post("/register", async (req, res) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return res.status(400).json({
      error: { code: "INVALID_BODY", message: "Body must be a JSON object" },
    });
  }
  const { email, password, name } = body as {
    email?: unknown;
    password?: unknown;
    name?: unknown;
  };

  if (typeof email !== "string" || !EMAIL_RE.test(email)) {
    return res.status(400).json({
      error: { code: "INVALID_EMAIL", message: "email must be a valid email address" },
    });
  }
  if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({
      error: {
        code: "WEAK_PASSWORD",
        message: `password must be at least ${MIN_PASSWORD_LENGTH} characters`,
      },
    });
  }
  if (name !== undefined && typeof name !== "string") {
    return res.status(400).json({
      error: { code: "INVALID_NAME", message: "name must be a string" },
    });
  }

  try {
    const session = await registerUser(email, password, name as string | undefined);
    return res.status(201).json(session);
  } catch (err) {
    if (err instanceof DuplicateEmailError) {
      return res.status(409).json({
        error: { code: "EMAIL_TAKEN", message: "A user with this email already exists" },
      });
    }
    return res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "Registration failed" },
    });
  }
});

/**
 * POST /auth/login — exchange email + password for a session.
 *
 *   200 — ok (returns { user, accessToken, refreshToken })
 *   400 — bad/missing fields
 *   401 — invalid credentials (deliberately the same answer for wrong email
 *         and wrong password — we do not leak which one was wrong)
 *   500 — unexpected failure
 */
router.post("/login", async (req, res) => {
  const body: unknown = req.body;
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return res.status(400).json({
      error: { code: "INVALID_BODY", message: "Body must be a JSON object" },
    });
  }
  const { email, password } = body as { email?: unknown; password?: unknown };
  if (typeof email !== "string" || email.length === 0) {
    return res.status(400).json({
      error: { code: "INVALID_EMAIL", message: "email is required" },
    });
  }
  if (typeof password !== "string" || password.length === 0) {
    return res.status(400).json({
      error: { code: "INVALID_PASSWORD", message: "password is required" },
    });
  }

  try {
    const session = await login(email, password);
    return res.status(200).json(session);
  } catch (err) {
    if (err instanceof InvalidCredentialsError) {
      return res.status(401).json({
        error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" },
      });
    }
    return res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "Login failed" },
    });
  }
});

/**
 * POST /auth/refresh — rotate a refresh token into a fresh session.
 *
 *   200 — ok (returns a NEW { user, accessToken, refreshToken } pair; the
 *         refresh token you sent is now revoked and can never be used again)
 *   400 — missing refreshToken
 *   401 — unknown, expired, or already-used refresh token
 *   500 — unexpected failure
 */
router.post("/refresh", async (req, res) => {
  const body: unknown = req.body;
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    typeof (body as { refreshToken?: unknown }).refreshToken !== "string"
  ) {
    return res.status(400).json({
      error: { code: "INVALID_REFRESH_TOKEN", message: "refreshToken is required" },
    });
  }

  try {
    const session = await refresh((body as { refreshToken: string }).refreshToken);
    return res.status(200).json(session);
  } catch (err) {
    if (err instanceof InvalidRefreshTokenError) {
      return res.status(401).json({
        error: { code: "INVALID_REFRESH_TOKEN", message: "Invalid refresh token" },
      });
    }
    return res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "Token refresh failed" },
    });
  }
});

/**
 * POST /auth/logout — revoke a refresh token.
 * Idempotent: an unknown or already-revoked token is a silent 200.
 *
 *   200 — ok
 *   400 — missing refreshToken
 *   500 — unexpected failure
 */
router.post("/logout", async (req, res) => {
  const body: unknown = req.body;
  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body) ||
    typeof (body as { refreshToken?: unknown }).refreshToken !== "string"
  ) {
    return res.status(400).json({
      error: { code: "INVALID_REFRESH_TOKEN", message: "refreshToken is required" },
    });
  }

  try {
    await logout((body as { refreshToken: string }).refreshToken);
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(500).json({
      error: { code: "INTERNAL_ERROR", message: "Logout failed" },
    });
  }
});

/**
 * GET /auth/me — who am I? (requires a valid access token)
 *
 *   200 — ok (returns { data: { id, email, role } })
 *   401 — missing/invalid/expired access token
 */
router.get("/me", requireAuth, (req, res) => {
  return res.status(200).json({
    data: { id: req.user!.id, email: req.user!.email, role: req.user!.role },
  });
});

export default router;