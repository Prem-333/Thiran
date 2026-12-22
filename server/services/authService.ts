import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { HttpError, listUserMemberships, type FestMembership } from '../auth/access.ts';
import {
  hashOpaqueToken,
  hashPassword,
  signSessionToken,
  verifyPassword,
} from '../auth/crypto.ts';
import { queryOne, withImmediateTransaction } from '../db/database.ts';

export interface AuthResult {
  token: string;
  user: {
    id: string;
    email: string;
    fullName: string;
  };
  memberships: FestMembership[];
}

interface UserRow {
  id: string;
  email: string;
  full_name: string;
  password_hash: string;
}

export function loginWithPassword(
  db: DatabaseSync,
  email: string,
  password: string,
  sessionSecret: string
): AuthResult {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@') || !password) {
    throw new HttpError(400, 'Enter a valid college email and password.', 'VALIDATION_ERROR');
  }

  const user = queryOne<UserRow>(
    db.prepare('SELECT id, email, full_name, password_hash FROM users WHERE email = ?'),
    normalizedEmail
  );

  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new HttpError(401, 'Incorrect email or password. Try again.', 'INVALID_CREDENTIALS');
  }

  const token = signSessionToken(user.id, user.email, sessionSecret);
  const memberships = listUserMemberships(db, user.id);

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
    },
    memberships,
  };
}

export function registerOrganiser(
  db: DatabaseSync,
  input: { email: string; fullName: string; password: string },
  sessionSecret: string
): AuthResult {
  const normalizedEmail = input.email.trim().toLowerCase();
  const fullName = input.fullName.trim();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new HttpError(400, 'Enter a valid college email address.', 'VALIDATION_ERROR');
  }
  if (!fullName) {
    throw new HttpError(400, 'Full name is required.', 'VALIDATION_ERROR');
  }
  if (input.password.length < 8) {
    throw new HttpError(400, 'Password must be at least 8 characters.', 'VALIDATION_ERROR');
  }

  const userId = `user-${crypto.randomUUID()}`;

  withImmediateTransaction(db, () => {
    const existing = queryOne<{ id: string }>(
      db.prepare('SELECT id FROM users WHERE email = ?'),
      normalizedEmail
    );
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists.', 'EMAIL_EXISTS');
    }

    db.prepare('INSERT INTO users (id, email, full_name, password_hash) VALUES (?, ?, ?, ?)').run(
      userId,
      normalizedEmail,
      fullName,
      hashPassword(input.password)
    );
  });

  const token = signSessionToken(userId, normalizedEmail, sessionSecret);
  return {
    token,
    user: {
      id: userId,
      email: normalizedEmail,
      fullName,
    },
    memberships: [],
  };
}

export function requestPasswordReset(
  db: DatabaseSync,
  email: string
): { sent: true; devResetToken?: string } {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new HttpError(400, 'Enter a valid college email address.', 'VALIDATION_ERROR');
  }

  const user = queryOne<{ id: string }>(
    db.prepare('SELECT id FROM users WHERE email = ?'),
    normalizedEmail
  );

  if (!user) {
    // Always return success without enumerating users
    return { sent: true };
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = hashOpaqueToken(rawToken);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  withImmediateTransaction(db, () => {
    db.prepare(
      'INSERT INTO password_resets (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)'
    ).run(`pr-${crypto.randomUUID()}`, user.id, tokenHash, expiresAt);
  });

  return {
    sent: true,
    devResetToken: process.env.NODE_ENV === 'production' ? undefined : rawToken,
  };
}

export function confirmPasswordReset(
  db: DatabaseSync,
  rawToken: string,
  newPassword: string
): void {
  if (!rawToken.trim()) {
    throw new HttpError(400, 'Reset token is required.', 'VALIDATION_ERROR');
  }
  if (newPassword.length < 8) {
    throw new HttpError(400, 'New password must be at least 8 characters.', 'VALIDATION_ERROR');
  }

  const tokenHash = hashOpaqueToken(rawToken.trim());
  const nowIso = new Date().toISOString();

  withImmediateTransaction(db, () => {
    const reset = queryOne<{ id: string; user_id: string; expires_at: string; used_at: string | null }>(
      db.prepare('SELECT id, user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?'),
      tokenHash
    );

    if (!reset || reset.used_at !== null || reset.expires_at <= nowIso) {
      throw new HttpError(400, 'Reset link is invalid or expired.', 'INVALID_RESET_TOKEN');
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(newPassword),
      reset.user_id
    );
    db.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?').run(nowIso, reset.id);
  });
}

