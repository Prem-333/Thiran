import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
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

const TEST_SECRET = 'test-secret-for-phase-4-schedule-tasks';
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'festpilot-p4-'));
  tempDirs.push(dir);
  return dir;
}

function extractCookie(res: Response): string {
  const raw = res.headers.get('set-cookie');
  return raw ? raw.split(';')[0] ?? '' : '';
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  }
});

describe('Phase 4: Schedule clash detection/recalculation & Dashboard tasks/approvals', () => {
  it('saves overlapping schedule slots as clashes and rechecks all slots on resolve and delete', async () => {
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

      const loginRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_ORGANISER_EMAIL, password: DEMO_ORGANISER_PASSWORD }),
      });
      const cookie = extractCookie(loginRes);

      // 1) Initial seeded clash: s7 on Day 1 Auditorium
      const initRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/schedule?day=1`, {
        headers: { Cookie: cookie },
      });
      expect(initRes.status).toBe(200);
      const initData = (await initRes.json()) as {
        slots: Array<{ id: string; clash: boolean; clashReason: string | null }>;
      };
      expect(initData.slots.filter((s) => s.clash)).toHaveLength(1);
      expect(initData.slots.find((s) => s.id === 's7')?.clash).toBe(true);

      // 2) Add an overlapping setup slot on Food Court Lawn (11–21 already occupied by s13)
      const overlapRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/schedule`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          venueId: 'food-court',
          day: 1,
          title: 'Setup: Extra dessert counter',
          kind: 'setup',
          startHour: 12,
          endHour: 14,
        }),
      });
      expect(overlapRes.status).toBe(201);
      const createdOverlap = (await overlapRes.json()) as {
        slot: { id: string; clash: boolean; clashReason: string | null };
        allDaySlots: Array<{ id: string; clash: boolean }>;
      };
      expect(createdOverlap.slot.clash).toBe(true);
      expect(createdOverlap.slot.clashReason).toContain('Student food stalls open');
      expect(createdOverlap.allDaySlots.filter((s) => s.clash)).toHaveLength(2);

      // 3) Resolve s7 into Seminar Hall A 16-17 (open) -> rechecks all slots, leaves only createdOverlap clashed
      const resolveS7 = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/schedule/s7`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          venueId: 'seminar-a',
          day: 1,
          startHour: 16,
          endHour: 17,
        }),
      });
      expect(resolveS7.status).toBe(200);
      const resolvedData = (await resolveS7.json()) as {
        slot: { id: string; clash: boolean; title: string };
        allDaySlots: Array<{ id: string; clash: boolean }>;
      };
      expect(resolvedData.slot.clash).toBe(false);
      expect(resolvedData.slot.title).toBe('Setup: Debate setup');
      expect(resolvedData.allDaySlots.filter((s) => s.clash)).toHaveLength(1);

      // 4) Moving createdOverlap into Seminar Hall A 16-17 now triggers a new overlap (against s7)
      const moveOverlap = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/schedule/${createdOverlap.slot.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            venueId: 'seminar-a',
            day: 1,
            startHour: 16,
            endHour: 18,
          }),
        }
      );
      expect(moveOverlap.status).toBe(200);
      const movedData = (await moveOverlap.json()) as {
        slot: { clash: boolean; clashReason: string | null };
      };
      expect(movedData.slot.clash).toBe(true);
      expect(movedData.slot.clashReason).toContain('Debate setup');

      // 5) Deleting s7 automatically rechecks remaining slots and clears createdOverlap's clash
      const delS7 = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/schedule/s7`, {
        method: 'DELETE',
        headers: { Cookie: cookie },
      });
      expect(delS7.status).toBe(200);
      const afterDel = (await delS7.json()) as {
        slots: Array<{ id: string; clash: boolean }>;
      };
      expect(afterDel.slots.filter((s) => s.clash)).toHaveLength(0);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });

  it('supports Dashboard tasks & approvals CRUD and blocks volunteer access', async () => {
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

      const orgLogin = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_ORGANISER_EMAIL, password: DEMO_ORGANISER_PASSWORD }),
      });
      const orgCookie = extractCookie(orgLogin);

      const volLogin = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_VOLUNTEER_EMAIL, password: DEMO_VOLUNTEER_PASSWORD }),
      });
      const volCookie = extractCookie(volLogin);

      // Volunteer denied tasks & approvals
      const volDeny = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/tasks`, {
        headers: { Cookie: volCookie },
      });
      expect(volDeny.status).toBe(403);

      // List seeded tasks & approvals
      const listRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/tasks`, {
        headers: { Cookie: orgCookie },
      });
      expect(listRes.status).toBe(200);
      const listData = (await listRes.json()) as {
        tasks: Array<{ id: string; title: string; status: string }>;
        approvals: Array<{ id: string; status: string }>;
      };
      expect(listData.tasks).toHaveLength(5);
      expect(listData.approvals).toHaveLength(4);

      // Create task
      const createRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
        body: JSON.stringify({
          title: 'Test radio battery packs',
          area: 'Logistics',
          owner: 'Rohan Kulkarni',
          due: 'Today, 7:00 PM',
          status: 'Due today',
        }),
      });
      expect(createRes.status).toBe(201);
      const afterCreate = (await createRes.json()) as {
        tasks: Array<{ id: string; title: string; status: string }>;
      };
      const createdTask = afterCreate.tasks.find((t) => t.title === 'Test radio battery packs')!;
      expect(createdTask).toBeTruthy();

      // Update task status and title
      const updateRes = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/tasks/${createdTask.id}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
          body: JSON.stringify({ title: 'Test walkie-talkie batteries', status: 'In progress' }),
        }
      );
      expect(updateRes.status).toBe(200);
      const afterUpdate = (await updateRes.json()) as {
        tasks: Array<{ id: string; title: string; status: string }>;
      };
      expect(afterUpdate.tasks.find((t) => t.id === createdTask.id)).toMatchObject({
        title: 'Test walkie-talkie batteries',
        status: 'In progress',
      });

      // Toggle Done
      const toggleRes = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/tasks/${createdTask.id}/toggle`,
        { method: 'PATCH', headers: { Cookie: orgCookie } }
      );
      expect(toggleRes.status).toBe(200);
      const afterToggle = (await toggleRes.json()) as {
        tasks: Array<{ id: string; status: string }>;
      };
      expect(afterToggle.tasks.find((t) => t.id === createdTask.id)?.status).toBe('Done');

      // Delete task
      const delRes = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/tasks/${createdTask.id}`,
        { method: 'DELETE', headers: { Cookie: orgCookie } }
      );
      expect(delRes.status).toBe(200);
      const afterDel = (await delRes.json()) as { tasks: Array<{ id: string }> };
      expect(afterDel.tasks.some((t) => t.id === createdTask.id)).toBe(false);

      // Approve and undo approval status
      const appRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/approvals/a1/approve`, {
        method: 'POST',
        headers: { Cookie: orgCookie },
      });
      expect(appRes.status).toBe(200);
      const afterApp = (await appRes.json()) as {
        approvals: Array<{ id: string; status: string }>;
      };
      expect(afterApp.approvals.find((a) => a.id === 'a1')?.status).toBe('Approved');

      const undoAppRes = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/approvals/a1/status`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
          body: JSON.stringify({ status: 'Waiting' }),
        }
      );
      expect(undoAppRes.status).toBe(200);
      const afterUndoApp = (await undoAppRes.json()) as {
        approvals: Array<{ id: string; status: string }>;
      };
      expect(afterUndoApp.approvals.find((a) => a.id === 'a1')?.status).toBe('Waiting');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });
});

