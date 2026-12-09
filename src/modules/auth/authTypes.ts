/**
 * Shared shapes and rules for the auth module (Step 5).
 *
 * `role` is a plain String in the database (the same convention we used for
 * Event.status) — this file is the ONE place that knows which values are legal
 * and what each one means, and the RBAC guards validate against it.
 */

export const ROLES = ["ATTENDEE", "ORGANIZER", "ADMIN"] as const;
export type Role = (typeof ROLES)[number];

/** The public shape of a user. `passwordHash` is NEVER part of this. */
export interface AuthUser {
  id: number;
  email: string;
  name: string | null;
  role: Role;
  createdAt: string;
}

/** A full authenticated session, returned by register / login / refresh. */
export interface AuthSession {
  user: AuthUser;
  /** Short-lived JWT — send it as `Authorization: Bearer <accessToken>`. */
  accessToken: string;
  /** Long-lived, single-use opaque token — store it, use it only on refresh. */
  refreshToken: string;
}

/** Thrown when no user exists for a given id (routes turn it into a 404). */
export class UserNotFoundError extends Error {
  constructor(
    public readonly userId: number,
  ) {
    super(`No user with id ${userId}`);
    this.name = "UserNotFoundError";
  }
}

/** Thrown when the email/password combination is wrong (route turns it into a 401). */
export class InvalidCredentialsError extends Error {
  constructor() {
    super("Invalid email or password");
    this.name = "InvalidCredentialsError";
  }
}

/** Thrown when a refresh token is missing, unknown, expired, or already used (route → 401). */
export class InvalidRefreshTokenError extends Error {
  constructor() {
    super("Invalid refresh token");
    this.name = "InvalidRefreshTokenError";
  }
}

/** Thrown when registering with an email that is already taken (route → 409). */
export class DuplicateEmailError extends Error {
  constructor(
    public readonly email: string,
  ) {
    super(`A user with email ${email} already exists`);
    this.name = "DuplicateEmailError";
  }
}