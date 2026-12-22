import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { Worker } from 'node:worker_threads';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { applySchema, openDatabase } from '../server/db/database.ts';
import {
  DEMO_FEST_ID,
  DEMO_ORGANISER_EMAIL,
  DEMO_ORGANISER_PASSWORD,
  DEMO_VOLUNTEER_EMAIL,
  DEMO_VOLUNTEER_PASSWORD,
  seedDatabase,
} from '../server/seedData.ts';

const TEST_SECRET = 'test-secret-for-festpilot-http-api';
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'festpilot-api-'));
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

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  if (!raw) return '';
  return raw.split(';')[0] ?? '';
}

describe('HTTP API end-to-end: Auth, Setup, Blueprint, Schedule, Budget, Vendors, Risks & Concurrency', () => {
  it('supports login/cookie auth, password reset, setup/blueprint upload, schedule, budget, and volunteer portal over HTTP', async () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'api.sqlite');
    const uploadDir = path.join(dir, 'uploads');
    const db = openDatabase(dbPath);
    applySchema(db);
    seedDatabase(db);

    const app = createApp({ db, sessionSecret: TEST_SECRET, uploadDir });
    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const port = (server.address() as AddressInfo).port;
      const base = `http://127.0.0.1:${port}`;

      // Health & malformed JSON check
      const health = await fetch(`${base}/api/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toEqual({ ok: true });

      const badJson = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{broken',
      });
      expect(badJson.status).toBe(400);

      // Wrong password returns 401
      const badLogin = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_ORGANISER_EMAIL, password: 'wrong-password' }),
      });
      expect(badLogin.status).toBe(401);

      // Valid organiser login sets HttpOnly cookie
      const orgLogin = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_ORGANISER_EMAIL, password: DEMO_ORGANISER_PASSWORD }),
      });
      expect(orgLogin.status).toBe(200);
      const orgCookie = extractCookie(orgLogin);
      expect(orgCookie).toContain('festpilot_session=');

      // Password reset flow
      const resetReq = await fetch(`${base}/api/auth/reset-request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_VOLUNTEER_EMAIL }),
      });
      expect(resetReq.status).toBe(200);
      const resetBody = (await resetReq.json()) as { sent: boolean; devResetToken?: string };
      expect(resetBody.sent).toBe(true);
      expect(resetBody.devResetToken).toBeTruthy();

      const confirmReset = await fetch(`${base}/api/auth/reset-confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetBody.devResetToken, newPassword: 'NewVolunteer2027!' }),
      });
      expect(confirmReset.status).toBe(200);

      const volLogin = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_VOLUNTEER_EMAIL, password: 'NewVolunteer2027!' }),
      });
      expect(volLogin.status).toBe(200);
      const volCookie = extractCookie(volLogin);

      // Organiser blueprint upload & retrieval; volunteer denied blueprint access
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), 'campus.png');
      const uploadRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/blueprint`, {
        method: 'POST',
        headers: { Cookie: orgCookie },
        body: form,
      });
      expect(uploadRes.status).toBe(201);

      const getBlueprintOrg = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/blueprint`, {
        headers: { Cookie: orgCookie },
      });
      expect(getBlueprintOrg.status).toBe(200);

      const getBlueprintVol = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/blueprint`, {
        headers: { Cookie: volCookie },
      });
      expect(getBlueprintVol.status).toBe(403);

      // Invalid schedule hour returns 400 rather than 500
      const badSlot = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
        body: JSON.stringify({
          venueId: 'auditorium',
          day: 1,
          title: 'Invalid slot',
          kind: 'event',
          startHour: 25,
          endHour: 26,
        }),
      });
      expect(badSlot.status).toBe(400);

      // Volunteer portal: cannot attend + reinstate
      const portalRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/volunteer-portal`, {
        headers: { Cookie: volCookie },
      });
      const portal = (await portalRes.json()) as { shifts: Array<{ assignmentId: string; status: string }> };
      const firstId = portal.shifts[0].assignmentId;

      const cannotAttend = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/volunteer-portal/assignments/${firstId}/cannot-attend`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: volCookie },
          body: JSON.stringify({ reason: 'Class or exam clash' }),
        }
      );
      expect(cannotAttend.status).toBe(200);
      const afterCannot = (await cannotAttend.json()) as {
        shifts: Array<{ assignmentId: string; status: string }>;
      };
      expect(afterCannot.shifts.find((s) => s.assignmentId === firstId)?.status).toBe(
        'Replacement requested'
      );

      const reinstate = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/volunteer-portal/assignments/${firstId}/reinstate`,
        {
          method: 'POST',
          headers: { Cookie: volCookie },
        }
      );
      expect(reinstate.status).toBe(200);

      // Invalid day query parameter returns 400
      const badDay = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/volunteers?day=abc`, {
        headers: { Cookie: orgCookie },
      });
      expect(badDay.status).toBe(400);

      // Update vendor status & unassign volunteer
      const vendorStatusRes = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/vendors/v1/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
          body: JSON.stringify({ status: 'Confirmed' }),
        }
      );
      expect(vendorStatusRes.status).toBe(200);
      const vendorPayload = (await vendorStatusRes.json()) as {
        vendors: Array<{ id: string; status: string }>;
      };
      expect(vendorPayload.vendors.find((v) => v.id === 'v1')?.status).toBe('Confirmed');

      const assignRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/shifts/sh2/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
        body: JSON.stringify({ volunteerId: 'vol-sp-arjun' }),
      });
      expect(assignRes.status).toBe(201);

      const unassignRes = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/shifts/sh2/assign/vol-sp-arjun`,
        { method: 'DELETE', headers: { Cookie: orgCookie } }
      );
      expect(unassignRes.status).toBe(200);

      // Password reset back to seeded password check (token is single-use)
      const reuseReset = await fetch(`${base}/api/auth/reset-confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetBody.devResetToken, newPassword: DEMO_VOLUNTEER_PASSWORD }),
      });
      expect(reuseReset.status).toBe(400);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });

  it('enforces the 6-hour limit when two real worker threads write concurrently to the same SQLite DB', async () => {
    const dir = makeTempDir();
    const dbPath = path.join(dir, 'concurrent.sqlite');
    const db = openDatabase(dbPath);
    applySchema(db);
    seedDatabase(db);

    db.prepare(
      `INSERT INTO shifts (id, fest_id, day, role, venue_id, venue_label, time_range, hours, required_count, team_lead_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('sh-w1', DEMO_FEST_ID, 1, 'Gate W1', null, 'Gate 1', '9 AM – 1 PM', 4, 2, 'tl1');
    db.prepare(
      `INSERT INTO shifts (id, fest_id, day, role, venue_id, venue_label, time_range, hours, required_count, team_lead_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run('sh-w2', DEMO_FEST_ID, 1, 'Gate W2', null, 'Gate 2', '2 PM – 6 PM', 4, 2, 'tl1');
    db.close();

    const workerScript = `
      const { workerData, parentPort } = require('node:worker_threads');
      const { DatabaseSync } = require('node:sqlite');
      const db = new DatabaseSync(workerData.dbPath);
      db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
      let attempts = 0;
      while (true) {
        try {
          db.exec('BEGIN IMMEDIATE;');
          db.prepare("INSERT INTO shift_assignments (id, fest_id, shift_id, volunteer_id, status) VALUES (?, ?, ?, ?, 'Confirmed')")
            .run(workerData.assignId, workerData.festId, workerData.shiftId, workerData.volunteerId);
          db.exec('COMMIT;');
          db.close();
          parentPort.postMessage({ ok: true });
          break;
        } catch (err) {
          try { db.exec('ROLLBACK;'); } catch {}
          if (String(err.message).includes('SQLITE_BUSY') && attempts < 10) {
            attempts++;
            continue;
          }
          db.close();
          parentPort.postMessage({ ok: false, error: String(err.message) });
          break;
        }
      }
    `;

    const runWorker = (assignId: string, shiftId: string) =>
      new Promise<{ ok: boolean; error?: string }>((resolve, reject) => {
        const w = new Worker(workerScript, {
          eval: true,
          workerData: {
            dbPath,
            assignId,
            festId: DEMO_FEST_ID,
            shiftId,
            volunteerId: 'vol-sp-arjun',
          },
        });
        let result: { ok: boolean; error?: string } | null = null;
        w.on('message', (msg) => {
          result = msg as { ok: boolean; error?: string };
        });
        w.on('error', reject);
        w.on('exit', () => {
          if (result) resolve(result);
          else reject(new Error('Worker exited without result'));
        });
      });

    const [r1, r2] = await Promise.all([
      runWorker('assign-w1', 'sh-w1'),
      runWorker('assign-w2', 'sh-w2'),
    ]);

    const successes = [r1, r2].filter((r) => r.ok);
    const failures = [r1, r2].filter((r) => !r.ok);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);
    expect(failures[0].error).toContain('VOLUNTEER_HOURS_EXCEEDED');
  });
});

