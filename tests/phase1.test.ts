import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { hashPassword, signSessionToken } from '../server/auth/crypto.ts';
import { applySchema, openDatabase } from '../server/db/database.ts';
import {
  DEMO_FEST_ID,
  DEMO_ORGANISER_EMAIL,
  DEMO_ORGANISER_ID,
  DEMO_VOLUNTEER_EMAIL,
  DEMO_VOLUNTEER_ID,
  DEMO_VOLUNTEER_USER_ID,
  seedDatabase,
} from '../server/seedData.ts';
import {
  applyWhatIfScenario,
  getBudgetForOrganiser,
  switchActiveBudgetPlan,
} from '../server/services/financeOpsService.ts';
import {
  createScheduleSlot,
  deleteScheduleSlot,
  listScheduleSlots,
  resolveScheduleSlot,
} from '../server/services/scheduleService.ts';
import {
  assignVolunteerToShift,
  getVolunteerPortalData,
  markVolunteerCannotAttend,
  reinstateVolunteerAssignment,
} from '../server/services/volunteerService.ts';

const TEST_SECRET = 'test-secret-for-festpilot-phase-1-suite';
const tempDirs: string[] = [];

function makeTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'festpilot-test-'));
  tempDirs.push(dir);
  return path.join(dir, 'test.sqlite');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Phase 1: Schema, seed, access rules, 6-hour limit & clash detection', () => {
  it('seeds idempotently, unifies venues, flags seeded clash, and preserves paid amounts across plans/What-If', () => {
    const db = openDatabase(':memory:');
    try {
      applySchema(db);
      const first = seedDatabase(db);
      const second = seedDatabase(db);
      expect(first.alreadySeeded).toBe(false);
      expect(second.alreadySeeded).toBe(true);

      const venues = db
        .prepare('SELECT id FROM venues WHERE fest_id = ?')
        .all(DEMO_FEST_ID) as Array<{ id: string }>;
      expect(venues).toHaveLength(5);

      const slots = listScheduleSlots(db, DEMO_ORGANISER_ID, DEMO_FEST_ID, 1);
      const clashSlots = slots.filter((s) => s.clash);
      expect(clashSlots).toHaveLength(1);
      expect(clashSlots[0].id).toBe('s7');

      const budgetBefore = getBudgetForOrganiser(db, DEMO_ORGANISER_ID, DEMO_FEST_ID);
      expect(budgetBefore.reserveWarning).toContain('below 10%');
      const paidBefore = budgetBefore.items.reduce((sum, item) => sum + item.paid, 0);
      expect(paidBefore).toBe(185000);

      const switched = switchActiveBudgetPlan(db, DEMO_ORGANISER_ID, DEMO_FEST_ID, 'save');
      expect(switched.activePlan).toBe('save');
      expect(switched.items.reduce((sum, item) => sum + item.paid, 0)).toBe(185000);

      const afterWhatIf = applyWhatIfScenario(
        db,
        DEMO_ORGANISER_ID,
        DEMO_FEST_ID,
        'scen-sponsor-withdraw-2l'
      );
      expect(afterWhatIf.activePlan).toBe('save');
      expect(afterWhatIf.totalBudgetSetting).toBe(600000);
      expect(afterWhatIf.items.reduce((sum, item) => sum + item.paid, 0)).toBe(185000);
    } finally {
      db.close();
    }
  });

  it('enforces access rules across unauthenticated users, cross-fest organisers, and volunteers', async () => {
    const dbPath = makeTempDbPath();
    const db = openDatabase(dbPath);
    applySchema(db);
    seedDatabase(db);

    // Create a second organiser and second fest to test cross-fest isolation
    db.prepare('INSERT INTO users (id, email, full_name, password_hash) VALUES (?, ?, ?, ?)').run(
      'user-org-2',
      'other@college.edu',
      'Other Org',
      hashPassword('OtherPass123!')
    );
    db.prepare(
      `INSERT INTO fests (id, name, type, start_date, end_date, expected_crowd, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run('fest-other', 'Other Fest', 'Tech fest', '2027-04-01', '2027-04-02', 500, 'user-org-2');
    db.prepare('INSERT INTO fest_budget_settings (fest_id, total_budget, backup_reserve_target) VALUES (?, ?, ?)').run(
      'fest-other',
      200000,
      20000
    );
    db.prepare('INSERT INTO fest_members (id, fest_id, user_id, role) VALUES (?, ?, ?, ?)').run(
      'fm-other-1',
      'fest-other',
      'user-org-2',
      'organiser'
    );

    const app = createApp({
      db,
      sessionSecret: TEST_SECRET,
      uploadDir: path.dirname(dbPath),
    });

    const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const port = (server.address() as AddressInfo).port;
      const base = `http://127.0.0.1:${port}`;
      const org1Token = signSessionToken(DEMO_ORGANISER_ID, DEMO_ORGANISER_EMAIL, TEST_SECRET);
      const org2Token = signSessionToken('user-org-2', 'other@college.edu', TEST_SECRET);
      const volToken = signSessionToken(DEMO_VOLUNTEER_USER_ID, DEMO_VOLUNTEER_EMAIL, TEST_SECRET);

      // 1) Unauthenticated rejected
      const unauth = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/budget`);
      expect(unauth.status).toBe(401);

      // 2) Cross-fest organiser isolation
      const crossFest = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/budget`, {
        headers: { Authorization: `Bearer ${org2Token}` },
      });
      expect(crossFest.status).toBe(403);

      const ownFest = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/budget`, {
        headers: { Authorization: `Bearer ${org1Token}` },
      });
      expect(ownFest.status).toBe(200);

      // 3) Volunteer cannot view budget, vendors, risks, schedule, or organiser volunteer roster
      for (const restricted of ['budget', 'vendors', 'risks', 'schedule', 'volunteers']) {
        const res = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/${restricted}`, {
          headers: { Authorization: `Bearer ${volToken}` },
        });
        expect(res.status, `Volunteer should be denied /${restricted}`).toBe(403);
      }

      // 4) Volunteer portal returns only their own shifts, assigned team leads, and venue layout (no problem_note)
      const portalRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/volunteer-portal`, {
        headers: { Authorization: `Bearer ${volToken}` },
      });
      expect(portalRes.status).toBe(200);
      const portal = (await portalRes.json()) as ReturnType<typeof getVolunteerPortalData>;
      expect(portal.volunteer.id).toBe(DEMO_VOLUNTEER_ID);
      expect(portal.shifts).toHaveLength(3);
      expect(portal.venues).toHaveLength(5);
      expect('problemNote' in portal.venues[0]).toBe(false);
      expect('problem_note' in portal.venues[0]).toBe(false);
      expect('totalBudget' in portal.fest).toBe(false);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });

  it('enforces the 6-hour daily volunteer limit in DB including concurrent saves and Undo', async () => {
    const dbPath = makeTempDbPath();
    const db1 = openDatabase(dbPath);
    const db2 = openDatabase(dbPath);
    try {
      applySchema(db1);
      seedDatabase(db1);

      // 1) Nisha Verma already has 2h on Day 1; adding 6h shift (sh6) = 8h must fail
      expect(() =>
        assignVolunteerToShift(db1, DEMO_ORGANISER_ID, DEMO_FEST_ID, 'vol-sp-nisha', 'sh6')
      ).toThrow(/6 hrs max|6 hours/i);

      // 2) Create two 4-hour shifts on Day 1 and race two separate connections for Arjun Patel (0h -> 4+4=8h)
      db1
        .prepare(
          `INSERT INTO shifts (id, fest_id, day, role, venue_id, venue_label, time_range, hours, required_count, team_lead_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run('sh-race-1', DEMO_FEST_ID, 1, 'Gate relief A', null, 'Gate 1', '9 AM – 1 PM', 4, 2, 'tl1');
      db1
        .prepare(
          `INSERT INTO shifts (id, fest_id, day, role, venue_id, venue_label, time_range, hours, required_count, team_lead_id)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run('sh-race-2', DEMO_FEST_ID, 1, 'Gate relief B', null, 'Gate 2', '2 PM – 6 PM', 4, 2, 'tl1');

      const results = await Promise.allSettled([
        Promise.resolve().then(() =>
          assignVolunteerToShift(db1, DEMO_ORGANISER_ID, DEMO_FEST_ID, 'vol-sp-arjun', 'sh-race-1')
        ),
        Promise.resolve().then(() =>
          assignVolunteerToShift(db2, DEMO_ORGANISER_ID, DEMO_FEST_ID, 'vol-sp-arjun', 'sh-race-2')
        ),
      ]);

      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      // 3) Day 2 shift succeeds for Arjun Patel because the 6-hour limit is per day
      expect(() =>
        assignVolunteerToShift(db1, DEMO_ORGANISER_ID, DEMO_FEST_ID, 'vol-sp-arjun', 'sh10')
      ).not.toThrow();

      // 4) Replacement requested frees Siddharth's 6h Day 1 hours; taking a 4h Day 1 shift then blocks Undo
      const siddharthDay1 = getVolunteerPortalData(db1, DEMO_VOLUNTEER_USER_ID, DEMO_FEST_ID).shifts.find(
        (s) => s.day === 1
      )!;
      markVolunteerCannotAttend(
        db1,
        DEMO_VOLUNTEER_USER_ID,
        DEMO_FEST_ID,
        siddharthDay1.assignmentId,
        'Exam clash'
      );

      // Now Siddharth has 0 active hours on Day 1, so taking sh-race-2 (4h) succeeds
      assignVolunteerToShift(db1, DEMO_ORGANISER_ID, DEMO_FEST_ID, DEMO_VOLUNTEER_ID, 'sh-race-2');

      // Reinstating the 6h Day 1 shift must fail (4 + 6 = 10 > 6)
      expect(() =>
        reinstateVolunteerAssignment(db1, DEMO_VOLUNTEER_USER_ID, DEMO_FEST_ID, siddharthDay1.assignmentId)
      ).toThrow(/6 hrs max|6 hours/i);

      // Removing the 4h assignment allows reinstatement
      db1
        .prepare('DELETE FROM shift_assignments WHERE shift_id = ? AND volunteer_id = ?')
        .run('sh-race-2', DEMO_VOLUNTEER_ID);
      expect(() =>
        reinstateVolunteerAssignment(db1, DEMO_VOLUNTEER_USER_ID, DEMO_FEST_ID, siddharthDay1.assignmentId)
      ).not.toThrow();
    } finally {
      db1.close();
      db2.close();
    }
  });

  it('flags overlapping venue slots as clashes and rechecks all slots on resolve and delete', () => {
    const db = openDatabase(':memory:');
    try {
      applySchema(db);
      seedDatabase(db);

      // 1) Adjacent slot (12-13 between 10-12 and 14-17 in Auditorium) is NOT a clash
      const adjacent = createScheduleSlot(db, DEMO_ORGANISER_ID, DEMO_FEST_ID, {
        venueId: 'auditorium',
        day: 1,
        title: 'Lunch break check',
        kind: 'setup',
        startHour: 12,
        endHour: 13,
      });
      expect(adjacent.slot.clash).toBe(false);

      // 2) Overlapping slot in Seminar Hall A (11-13 overlaps 10-12 UI design workshop) is saved AND flagged
      const overlapping = createScheduleSlot(db, DEMO_ORGANISER_ID, DEMO_FEST_ID, {
        venueId: 'seminar-a',
        day: 1,
        title: 'Tech talk prep',
        kind: 'setup',
        startHour: 11,
        endHour: 13,
      });
      expect(overlapping.slot.clash).toBe(true);
      expect(overlapping.slot.clashReason).toContain('UI design workshop');

      // 3) Resolving into an occupied slot (14-16 overlaps General quiz prelims) stays flagged as a clash
      const badResolve = resolveScheduleSlot(db, DEMO_ORGANISER_ID, DEMO_FEST_ID, overlapping.slot.id, {
        venueId: 'seminar-a',
        startHour: 14,
        endHour: 16,
      });
      expect(badResolve.slot.clash).toBe(true);
      expect(badResolve.slot.clashReason).toContain('General quiz prelims');

      // 4) Resolving into free slot (16-18 in Seminar Hall A) clears clash
      const cleanResolve = resolveScheduleSlot(db, DEMO_ORGANISER_ID, DEMO_FEST_ID, overlapping.slot.id, {
        venueId: 'seminar-a',
        startHour: 16,
        endHour: 18,
      });
      expect(cleanResolve.slot.clash).toBe(false);
      expect(cleanResolve.slot.clashReason).toBeNull();

      // 5) Deleting the primary overlapping slot ('s6' Classical dance finals) automatically clears 's7' clash
      const afterDelete = deleteScheduleSlot(db, DEMO_ORGANISER_ID, DEMO_FEST_ID, 's6');
      const s7 = afterDelete.find((s) => s.id === 's7');
      expect(s7?.clash).toBe(false);
      expect(s7?.clashReason).toBeNull();
    } finally {
      db.close();
    }
  });
});

