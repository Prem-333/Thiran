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

const TEST_SECRET = 'test-secret-for-phase-5-volunteers';
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'festpilot-p5-'));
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

describe('Phase 5: Volunteers management, account linking, 6-hour cap, mobile portal & incidents', () => {
  it('links volunteer login account, assigns shifts with 6-hour limit, updates replacement state, and persists live incidents', async () => {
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

      // 1) Create a new team lead, spare volunteer, and shift
      const leadRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/team-leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
        body: JSON.stringify({ name: 'Vikram Patel', area: 'Night Gates', phone: '+91 98200 12345' }),
      });
      expect(leadRes.status).toBe(201);
      const { teamLead } = (await leadRes.json()) as { teamLead: { id: string } };

      const volCreate = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/volunteers`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
        body: JSON.stringify({
          name: 'Tara Kapoor',
          year: '2nd year',
          preferredRole: 'Crowd exit guide',
        }),
      });
      expect(volCreate.status).toBe(201);
      const { volunteer: tara } = (await volCreate.json()) as { volunteer: { id: string } };

      const shiftRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/shifts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
        body: JSON.stringify({
          day: 1,
          role: 'Night exit patrol',
          venueLabel: 'Gate 3',
          timeRange: '7:00 PM – 11:00 PM',
          hours: 4,
          requiredCount: 2,
          teamLeadId: teamLead.id,
        }),
      });
      expect(shiftRes.status).toBe(201);
      const volData = (await shiftRes.json()) as {
        shifts: Array<{ id: string; role: string }>;
      };
      const nightShift = volData.shifts.find((s) => s.role === 'Night exit patrol')!;
      expect(nightShift).toBeTruthy();

      // 2) Link Tara to a new login account
      const linkRes = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/volunteers/${tara.id}/link-account`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
          body: JSON.stringify({ email: 'tara.kapoor@college.edu', password: 'TaraPass2027!' }),
        }
      );
      expect(linkRes.status).toBe(200);

      // Assign Tara to sh2 (6h on Day 1) then try assigning to nightShift (4h) -> 409 Exceeds 6 hrs
      const assign6h = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/shifts/sh2/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
        body: JSON.stringify({ volunteerId: tara.id }),
      });
      expect(assign6h.status).toBe(201);

      const assignOver = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/shifts/${nightShift.id}/assign`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: orgCookie },
          body: JSON.stringify({ volunteerId: tara.id }),
        }
      );
      expect(assignOver.status).toBe(409);

      // Sign in as Tara and confirm her portal returns only her 1 shift (not Siddharth's 3 shifts)
      const taraLogin = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'tara.kapoor@college.edu', password: 'TaraPass2027!' }),
      });
      expect(taraLogin.status).toBe(200);
      const taraCookie = extractCookie(taraLogin);

      const taraPortalRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/volunteer-portal`, {
        headers: { Cookie: taraCookie },
      });
      expect(taraPortalRes.status).toBe(200);
      const taraPortal = (await taraPortalRes.json()) as {
        volunteer: { name: string };
        shifts: Array<{ assignmentId: string; role: string }>;
      };
      expect(taraPortal.volunteer.name).toBe('Tara Kapoor');
      expect(taraPortal.shifts).toHaveLength(1);
      expect(taraPortal.shifts[0].role).toBe('Gate check-in');

      // 3) Tara marks "cannot attend" -> frees her 6h Day 1 spot on sh2 & surfaces replacement request
      const cannotRes = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/volunteer-portal/assignments/${taraPortal.shifts[0].assignmentId}/cannot-attend`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Cookie: taraCookie },
          body: JSON.stringify({ reason: 'Medical / feeling unwell' }),
        }
      );
      expect(cannotRes.status).toBe(200);

      const orgViewAfterCannot = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/volunteers?day=1`,
        { headers: { Cookie: orgCookie } }
      );
      const orgJson = (await orgViewAfterCannot.json()) as {
        shifts: Array<{
          id: string;
          assignedCount: number;
          replacementRequests: Array<{ name: string; reason: string | null }>;
        }>;
      };
      const sh2View = orgJson.shifts.find((s) => s.id === 'sh2')!;
      expect(sh2View.assignedCount).toBe(4);
      expect(sh2View.replacementRequests).toEqual([
        { id: tara.id, name: 'Tara Kapoor', reason: 'Medical / feeling unwell' },
      ]);

      // 4) Volunteer (Siddharth) can report a live incident, cannot list/resolve incidents; organiser can list & resolve
      const sidLogin = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: DEMO_VOLUNTEER_EMAIL, password: DEMO_VOLUNTEER_PASSWORD }),
      });
      const sidCookie = extractCookie(sidLogin);

      const incPost = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/incidents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: sidCookie },
        body: JSON.stringify({
          venue: 'Gate 1 (Main Entry)',
          category: 'Crowd queue',
          note: 'Queue backing up near scanner 2.',
        }),
      });
      expect(incPost.status).toBe(201);
      const { incident } = (await incPost.json()) as {
        incident: { id: string; reporter: string; status: string };
      };
      expect(incident.reporter).toBe('Siddharth Rao');
      expect(incident.status).toBe('Open');

      const volListInc = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/incidents`, {
        headers: { Cookie: sidCookie },
      });
      expect(volListInc.status).toBe(403);

      const orgResolveInc = await fetch(
        `${base}/api/fests/${DEMO_FEST_ID}/incidents/${incident.id}/resolve`,
        { method: 'PATCH', headers: { Cookie: orgCookie } }
      );
      expect(orgResolveInc.status).toBe(200);
      const resolvedList = (await orgResolveInc.json()) as {
        incidents: Array<{ id: string; status: string }>;
      };
      expect(resolvedList.incidents.find((i) => i.id === incident.id)?.status).toBe('Resolved');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });
});
