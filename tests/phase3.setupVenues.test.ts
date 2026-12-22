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
  seedDatabase,
} from '../server/seedData.ts';

const TEST_SECRET = 'test-secret-for-phase-3-setup-venues';
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'festpilot-p3-'));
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

describe('Phase 3: Fest setup, unified venues, priorities & blueprint upload', () => {
  it('supports creating a fest, updating details with reserve warning, unified venues CRUD, status updates, priorities, and blueprint validation', async () => {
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

      // 1) Create a brand new fest from scratch
      const createFestRes = await fetch(`${base}/api/fests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Utsav 2027',
          type: 'Cultural fest',
          startDate: '2027-04-10',
          endDate: '2027-04-12',
          expectedCrowd: 1200,
          totalBudget: 400000,
          backupReserveTarget: 20000,
        }),
      });
      expect(createFestRes.status).toBe(201);
      const created = (await createFestRes.json()) as {
        festDetails: { id: string; reserveBelowFloor: boolean; minReserve: number };
        priorities: Array<{ id: string; label: string; rank: number }>;
        venues: Array<unknown>;
      };
      expect(created.festDetails.reserveBelowFloor).toBe(true);
      expect(created.festDetails.minReserve).toBe(40000);
      expect(created.venues).toHaveLength(0);
      expect(created.priorities).toHaveLength(5);

      const newFestId = created.festDetails.id;

      // 2) Update reserve above 10% floor -> warning clears
      const patchRes = await fetch(`${base}/api/fests/${newFestId}/details`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ backupReserveTarget: 45000 }),
      });
      expect(patchRes.status).toBe(200);
      const patched = (await patchRes.json()) as {
        festDetails: { reserveBelowFloor: boolean; backupReserveTarget: number };
      };
      expect(patched.festDetails.reserveBelowFloor).toBe(false);
      expect(patched.festDetails.backupReserveTarget).toBe(45000);

      // 3) Load sample venues + create custom venue -> visible on both /setup and /venues
      const sampleRes = await fetch(`${base}/api/fests/${newFestId}/venues/sample`, {
        method: 'POST',
        headers: { Cookie: cookie },
      });
      expect(sampleRes.status).toBe(201);
      const sampleData = (await sampleRes.json()) as { venues: Array<{ id: string; name: string }> };
      expect(sampleData.venues).toHaveLength(5);

      const addVenueRes = await fetch(`${base}/api/fests/${newFestId}/venues`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'Robotics Quad',
          type: 'Outdoor',
          capacity: 300,
          exits: 2,
          powerPoints: 3,
        }),
      });
      expect(addVenueRes.status).toBe(201);
      const { venue: addedVenue } = (await addVenueRes.json()) as {
        venue: { id: string; status: string };
      };

      // Update status to Problem on Campus Map -> synced in Setup bundle too
      const probRes = await fetch(`${base}/api/fests/${newFestId}/venues/${addedVenue.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ status: 'Problem', problemNote: 'Generator cable fault' }),
      });
      expect(probRes.status).toBe(200);
      const { venue: updatedVenue } = (await probRes.json()) as {
        venue: { status: string; problemNote: string | null };
      };
      expect(updatedVenue.status).toBe('Problem');
      expect(updatedVenue.problemNote).toBe('Generator cable fault');

      // Delete the custom venue
      const delRes = await fetch(`${base}/api/fests/${newFestId}/venues/${addedVenue.id}`, {
        method: 'DELETE',
        headers: { Cookie: cookie },
      });
      expect(delRes.status).toBe(200);

      // 4) Reorder priorities
      const reversedIds = [...created.priorities].reverse().map((p) => p.id);
      const prioRes = await fetch(`${base}/api/fests/${newFestId}/priorities`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ orderedIds: reversedIds }),
      });
      expect(prioRes.status).toBe(200);
      const prioData = (await prioRes.json()) as {
        priorities: Array<{ id: string; label: string; rank: number }>;
      };
      expect(prioData.priorities[0].id).toBe(reversedIds[0]);
      expect(prioData.priorities[0].rank).toBe(1);

      // 5) Blueprint upload rejects invalid MIME type and accepts PDF
      const invalidForm = new FormData();
      invalidForm.append('file', new Blob(['hello'], { type: 'text/plain' }), 'notes.txt');
      const badUpload = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/blueprint`, {
        method: 'POST',
        headers: { Cookie: cookie },
        body: invalidForm,
      });
      expect(badUpload.status).toBe(400);

      const pdfForm = new FormData();
      pdfForm.append('file', new Blob(['%PDF-1.4'], { type: 'application/pdf' }), 'campus.pdf');
      const goodUpload = await fetch(`${base}/api/fests/${newFestId}/blueprint`, {
        method: 'POST',
        headers: { Cookie: cookie },
        body: pdfForm,
      });
      expect(goodUpload.status).toBe(201);
      expect(await goodUpload.json()).toEqual({
        blueprintFileName: 'campus.pdf',
        hasBlueprintFile: true,
      });
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });
});

