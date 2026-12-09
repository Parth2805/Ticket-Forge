import crypto from "node:crypto";
import jwt from "jsonwebtoken";

/**
 * Token service — the ONE place that knows HOW tokens are made and checked.
 *
 * Two different kinds of token, on purpose:
 *
 *  1. ACCESS token — a signed JWT (HS256). Short-lived (15 min) and sent with
 *     every request. Because it is only a *signed* blob, verifying it needs no
 *     database lookup at all — that is what keeps `requireAuth` cheap even on
 *     hot routes like ticket reservation.
 *
 *  2. REFRESH token — a long-lived (7 days), single-use OPAQUE random string
 *     (not a JWT). We never keep the raw value: the database stores only its
 *     SHA-256 hash, so even a database leak does not hand anyone a usable
 *     session. Using it ROTATES it (old one revoked, new one issued).
 */

const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const DEV_FALLBACK_SECRET = "ticketforge-dev-secret-do-not-use-in-production";

/**
 * Where the HS256 signing key comes from.
 *
 * In development we fall back to a fixed key (with a loud warning) so the
 * API works out of the box; in production `JWT_SECRET` is REQUIRED — failing
 * loudly beats silently signing tokens with a key everyone can guess.
 */
function signingSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be set in production");
  }
  console.warn(
    "[auth] JWT_SECRET is not set — using a development fallback key.",
  );
  return DEV_FALLBACK_SECRET;
}

/** What we encode into the short-lived access token. Kept tiny on purpose. */
export interface AccessPayload {
  /** The user id (`sub` is the standard JWT claim for "subject"). */
  sub: number;
  email: string;
  role: string;
}

export function signAccessToken(payload: AccessPayload): string {
  return jwt.sign(payload, signingSecret(), {
    algorithm: "HS256",
    issuer: "ticketforge-api",
    expiresIn: ACCESS_TTL_SECONDS,
  });
}

/**
 * Verify an access token. Throws when it is malformed, badly signed, issued
 * by someone else, or expired — `requireAuth` turns any throw into a 401.
 */
export function verifyAccessToken(token: string): AccessPayload {
  const decoded = jwt.verify(token, signingSecret(), {
    algorithms: ["HS256"],
    issuer: "ticketforge-api",
  });
  if (
    typeof decoded === "string" ||
    typeof decoded.sub !== "number" ||
    typeof decoded.email !== "string" ||
    typeof decoded.role !== "string"
  ) {
    throw new Error("Malformed access token");
  }
  return { sub: decoded.sub, email: decoded.email, role: decoded.role };
}

/** A fresh opaque refresh token: 48 random bytes, base64url-encoded. */
export function randomRefreshToken(): string {
  return crypto.randomBytes(48).toString("base64url");
}

/** We store only the SHA-256 hex digest of a refresh token in the database. */
export function hashRefreshToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/** When a refresh token issued right now expires (7 days from now). */
export function refreshExpiry(now: Date = new Date()): Date {
  return new Date(now.getTime() + REFRESH_TTL_MS);
}