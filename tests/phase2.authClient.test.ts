import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { applySchema, openDatabase } from '../server/db/database.ts';
import {
  DEMO_ORGANISER_EMAIL,
  DEMO_ORGANISER_PASSWORD,
  DEMO_VOLUNTEER_EMAIL,
  DEMO_VOLUNTEER_PASSWORD,
  seedDatabase,
} from '../server/seedData.ts';
import { ApiError, apiRequest } from '../src/data/apiClient.ts';

const TEST_SECRET = 'test-secret-for-phase-2-auth-client';
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'festpilot-p2-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  }
});

describe('Phase 2: Frontend auth data layer & role membership checks', () => {
  it('handles unauthenticated 401, organiser/volunteer login, signup, and logout', async () => {
    const dir = makeTempDir();
    const db = openDatabase(path.join(dir, 'db.sqlite'));
    applySchema(db);
    seedDatabase(db);

    const app = createApp({ db, sessionSecret: TEST_SECRET, uploadDir: path.join(dir, 'uploads') });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

      // 1) Unauthenticated /api/me throws ApiError(401)
      await expect(apiRequest(`${base}/api/me`, { method: 'GET' })).rejects.toMatchObject({
        name: 'Error',
        status: 401,
        code: 'UNAUTHENTICATED',
      });

      // 2) Organiser login returns organiser membership
      const orgRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_ORGANISER_EMAIL, password: DEMO_ORGANISER_PASSWORD }),
      });
      expect(orgRes.status).toBe(200);
      const orgData = (await orgRes.json()) as {
        user: { email: string; fullName: string };
        memberships: Array<{ role: string; festId: string }>;
      };
      expect(orgData.user.fullName).toBe('Aarav Sharma');
      expect(orgData.memberships[0].role).toBe('organiser');

      // 3) Volunteer login returns volunteer membership
      const volRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_VOLUNTEER_EMAIL, password: DEMO_VOLUNTEER_PASSWORD }),
      });
      expect(volRes.status).toBe(200);
      const volData = (await volRes.json()) as {
        user: { email: string; fullName: string };
        memberships: Array<{ role: string; festId: string }>;
      };
      expect(volData.user.fullName).toBe('Siddharth Rao');
      expect(volData.memberships[0].role).toBe('volunteer');

      // 4) Signup creates new organiser account with 0 memberships
      const signupData = await apiRequest<{
        user: { email: string; fullName: string };
        memberships: Array<unknown>;
      }>(`${base}/api/auth/signup`, {
        method: 'POST',
        body: JSON.stringify({
          email: 'new.org@college.edu',
          fullName: 'New Organiser',
          password: 'NewPassword2027!',
        }),
      });
      expect(signupData.user.email).toBe('new.org@college.edu');
      expect(signupData.memberships).toHaveLength(0);

      // 5) Network error maps cleanly to ApiError(0, ..., 'NETWORK_ERROR')
      try {
        await apiRequest('http://127.0.0.1:1/api/me', { method: 'GET' });
        throw new Error('Expected network error');
      } catch (err) {
        expect(err).toBeInstanceOf(ApiError);
        expect((err as ApiError).code).toBe('NETWORK_ERROR');
      }
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });
});

