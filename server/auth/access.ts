import type { Request } from 'express';
import type { DatabaseSync } from 'node:sqlite';
import { parseCookies, SESSION_COOKIE_NAME, verifySessionToken } from './crypto.ts';

export type MemberRole = 'organiser' | 'volunteer';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
}

export interface FestMembership {
  festId: string;
  userId: string;
  role: MemberRole;
  festName: string;
}

export class HttpError extends Error {
  public readonly status: number;
  public readonly code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function extractRequestToken(req: Request): string | null {
  const authHeader = req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  const cookies = parseCookies(req.header('cookie'));
  return cookies[SESSION_COOKIE_NAME] ?? null;
}

export function authenticateRequest(
  req: Request,
  db: DatabaseSync,
  sessionSecret: string
): AuthUser | null {
  const token = extractRequestToken(req);
  if (!token) return null;
  const payload = verifySessionToken(token, sessionSecret);
  if (!payload) return null;

  const row = db
    .prepare('SELECT id, email, full_name FROM users WHERE id = ?')
    .get(payload.sub) as { id: string; email: string; full_name: string } | undefined;

  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
  };
}

export function requireAuth(
  req: Request,
  db: DatabaseSync,
  sessionSecret: string
): AuthUser {
  const user = authenticateRequest(req, db, sessionSecret);
  if (!user) {
    throw new HttpError(401, 'Sign in required.', 'UNAUTHENTICATED');
  }
  return user;
}

export function listUserMemberships(db: DatabaseSync, userId: string): FestMembership[] {
  const rows = db
    .prepare(
      `SELECT fm.fest_id, fm.user_id, fm.role, f.name AS fest_name
       FROM fest_members fm
       JOIN fests f ON f.id = fm.fest_id
       WHERE fm.user_id = ?
       ORDER BY f.created_at ASC`
    )
    .all(userId) as Array<{
    fest_id: string;
    user_id: string;
    role: MemberRole;
    fest_name: string;
  }>;

  return rows.map((r) => ({
    festId: r.fest_id,
    userId: r.user_id,
    role: r.role,
    festName: r.fest_name,
  }));
}

export function getMembership(
  db: DatabaseSync,
  userId: string,
  festId: string
): FestMembership | null {
  const row = db
    .prepare(
      `SELECT fm.fest_id, fm.user_id, fm.role, f.name AS fest_name
       FROM fest_members fm
       JOIN fests f ON f.id = fm.fest_id
       WHERE fm.user_id = ? AND fm.fest_id = ?`
    )
    .get(userId, festId) as
    | { fest_id: string; user_id: string; role: MemberRole; fest_name: string }
    | undefined;

  if (!row) return null;
  return {
    festId: row.fest_id,
    userId: row.user_id,
    role: row.role,
    festName: row.fest_name,
  };
}

export function requireOrganiser(
  db: DatabaseSync,
  userId: string,
  festId: string
): FestMembership {
  const membership = getMembership(db, userId, festId);
  if (!membership || membership.role !== 'organiser') {
    throw new HttpError(403, 'Organiser access required for this fest.', 'FORBIDDEN');
  }
  return membership;
}

export function requireFestMember(
  db: DatabaseSync,
  userId: string,
  festId: string
): FestMembership {
  const membership = getMembership(db, userId, festId);
  if (!membership) {
    throw new HttpError(403, 'You do not have access to this fest.', 'FORBIDDEN');
  }
  return membership;
}

export function requireVolunteerRecord(
  db: DatabaseSync,
  userId: string,
  festId: string
): { id: string; festId: string; name: string } {
  const membership = requireFestMember(db, userId, festId);
  if (membership.role !== 'volunteer') {
    throw new HttpError(403, 'Volunteer account required.', 'FORBIDDEN');
  }

  const vol = db
    .prepare('SELECT id, fest_id, name FROM volunteers WHERE fest_id = ? AND user_id = ?')
    .get(festId, userId) as { id: string; fest_id: string; name: string } | undefined;

  if (!vol) {
    throw new HttpError(403, 'No volunteer profile linked to this account.', 'VOLUNTEER_NOT_LINKED');
  }
  return { id: vol.id, festId: vol.fest_id, name: vol.name };
}

