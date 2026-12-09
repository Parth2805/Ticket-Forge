import bcrypt from "bcryptjs";
import { prisma } from "../../lib/prisma";
import {
  AuthSession,
  AuthUser,
  DuplicateEmailError,
  InvalidCredentialsError,
  InvalidRefreshTokenError,
  UserNotFoundError,
} from "./authTypes";
import {
  hashRefreshToken,
  randomRefreshToken,
  refreshExpiry,
  signAccessToken,
} from "./authTokens";

/**
 * The data-access layer for auth (Step 5).
 *
 * Same separation as the events/tickets modules: routes call these functions
 * and never touch Prisma or the token internals directly.
 */

/** 10 rounds is the bcryptjs default and is plenty for a learning project. */
const BCRYPT_ROUNDS = 10;

/** A raw user row as Prisma returns it (before mapping to the public shape). */
interface UserRow {
  id: number;
  email: string;
  name: string | null;
  role: string;
  createdAt: Date;
}

/** Convert a database row into the public AuthUser shape (no passwordHash!). */
function toAuthUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role as AuthUser["role"],
    createdAt: row.createdAt.toISOString(),
  };
}

/** True when a Prisma error is a unique-constraint violation (code P2002). */
function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    (err as { code?: string }).code === "P2002"
  );
}

/**
 * Create the new session pair for a user:
 *  - sign the short-lived access token (pure crypto, no DB),
 *  - generate an opaque refresh token and store ONLY its hash.
 * The raw refresh token is returned exactly once and never kept server-side.
 */
async function issueSession(userId: number): Promise<AuthSession> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new UserNotFoundError(userId);

  const refreshToken = randomRefreshToken();
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: refreshExpiry(),
    },
  });

  return {
    user: toAuthUser(user),
    accessToken: signAccessToken({
      sub: user.id,
      email: user.email,
      role: user.role,
    }),
    refreshToken,
  };
}

/**
 * Register a new user (always with the default ATTENDEE role) and return a
 * ready-to-use session, so clients can go straight from sign-up to using the
 * API without a second round-trip.
 *
 * Throws DuplicateEmailError (→ 409) when the email is already taken.
 */
export async function registerUser(
  email: string,
  password: string,
  name?: string,
): Promise<AuthSession> {
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  try {
    const user = await prisma.user.create({
      data: { email, passwordHash, name: name ?? null },
    });
    return issueSession(user.id);
  } catch (err) {
    if (isUniqueConstraintError(err)) throw new DuplicateEmailError(email);
    throw err;
  }
}

/**
 * Log in with email + password.
 *
 * NOTE: a wrong email and a wrong password produce the SAME error — we do not
 * tell an attacker which part was wrong (that would make credential
 * enumeration trivial).
 */
export async function login(
  email: string,
  password: string,
): Promise<AuthSession> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) throw new InvalidCredentialsError();

  const passwordOk = await bcrypt.compare(password, user.passwordHash);
  if (!passwordOk) throw new InvalidCredentialsError();

  return issueSession(user.id);
}

/**
 * Exchange a valid refresh token for a FRESH session (token rotation).
 *
 * A refresh token is single-use: using it revokes it and issues a new one.
 * If a token that is ALREADY REVOKED shows up again, something is wrong — a
 * client bug, or (worst case) a stolen token being replayed — so we revoke
 * EVERY token for that user ("kill the whole family"). The user must log in
 * again. This is the classic refresh-token reuse-detection strategy.
 */
export async function refresh(refreshToken: string): Promise<AuthSession> {
  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(refreshToken) },
  });
  if (!row) throw new InvalidRefreshTokenError();

  if (row.revokedAt !== null) {
    // REUSE DETECTED → revoke the user's entire token family.
    await prisma.refreshToken.updateMany({
      where: { userId: row.userId },
      data: { revokedAt: new Date() },
    });
    throw new InvalidRefreshTokenError();
  }

  if (row.expiresAt <= new Date()) throw new InvalidRefreshTokenError();

  // Rotate: retire this token, then issue the next one in the chain.
  await prisma.refreshToken.update({
    where: { id: row.id },
    data: { revokedAt: new Date() },
  });
  return issueSession(row.userId);
}

/**
 * Log out: revoke a refresh token.
 * Idempotent — an unknown or already-revoked token is a silent success, so
 * repeated logouts never error.
 */
export async function logout(refreshToken: string): Promise<void> {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: hashRefreshToken(refreshToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/** Admin: list every user (never exposes passwordHash), ordered by id. */
export async function listUsers(): Promise<AuthUser[]> {
  const rows = await prisma.user.findMany({ orderBy: { id: "asc" } });
  return rows.map(toAuthUser);
}