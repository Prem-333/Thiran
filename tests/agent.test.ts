import type { AddressInfo } from 'node:net';
import { describe, expect, it } from 'vitest';
import { createApp } from '../server/app.ts';
import { applySchema, openDatabase } from '../server/db/database.ts';
import {
  DEMO_FEST_ID,
  DEMO_ORGANISER_EMAIL,
  DEMO_ORGANISER_PASSWORD,
  seedDatabase,
} from '../server/seedData.ts';
import {
  modifyPendingPlanFromText,
  processAgentPrompt,
} from '../src/agent/chatEngine';
import { applyPlanToState } from '../src/agent/executor';
import {
  buildCustomBudgetPlan,
  findBudgetItem,
  validatePlan,
  type AgentPlan,
} from '../src/agent/planner';
import { INITIAL_STATE } from '../src/data/seed';

describe('FestPilot AI Planner, Hard Rules, Multi-turn Edit & Execution', () => {
  it('builds a custom rupee-exact budget plan protecting Safety and 10% Reserve', () => {
    const plan = buildCustomBudgetPlan(650000, INITIAL_STATE);
    const check = validatePlan(plan, INITIAL_STATE);

    expect(check.passes).toBe(true);
    expect(check.violations).toHaveLength(0);

    const setOp = plan.operations.find((o) => o.type === 'set_budget_allocations');
    expect(setOp).toBeDefined();
    if (setOp && setOp.type === 'set_budget_allocations') {
      const total = setOp.allocations.reduce((sum, a) => sum + a.amount, 0);
      const security = setOp.allocations.find((a) => a.categoryId === 'security');
      const reserve = setOp.allocations.find((a) => a.categoryId === 'reserve');
      expect(total).toBe(650000);
      expect(security?.amount).toBeGreaterThanOrEqual(80000);
      expect(reserve?.amount).toBeGreaterThanOrEqual(65000);
    }
  });

  it('blocks any plan attempting to cut Security and medical spending', () => {
    const unsafePlan: AgentPlan = {
      id: 'test-unsafe-security',
      title: 'Cut security test',
      summary: 'Attempt to reduce security',
      why: 'Test rule guard',
      operations: [
        {
          type: 'adjust_budget_category',
          categoryId: 'security',
          categoryName: 'Security and medical',
          newAmount: 50000,
        },
      ],
      beforeAfter: [],
      passes: false,
      violations: [],
    };

    const check = validatePlan(unsafePlan, INITIAL_STATE);
    expect(check.passes).toBe(false);
    expect(check.violations.some((v) => v.rule === 'Never cut safety or medical spending')).toBe(
      true
    );
  });

  it('blocks scheduling an event that exceeds Auditorium capacity (600)', () => {
    const overflowPlan: AgentPlan = {
      id: 'test-capacity',
      title: 'Large Auditorium session',
      summary: 'Schedule 850 students in Auditorium',
      why: 'Test capacity guard',
      operations: [
        {
          type: 'add_schedule_slot',
          day: 2,
          venueId: 'auditorium',
          venueName: 'Auditorium',
          title: 'Mega Keynote',
          kind: 'event',
          startHour: 15,
          endHour: 17,
          expectedCrowd: 850,
        },
      ],
      beforeAfter: [],
      passes: false,
      violations: [],
    };

    const check = validatePlan(overflowPlan, INITIAL_STATE);
    expect(check.passes).toBe(false);
    expect(check.violations.some((v) => v.rule === 'Never exceed venue capacity')).toBe(true);
  });

  it('blocks volunteer assignment that pushes a volunteer past 6 hours/day', () => {
    // Karan Mehta (sp5) already has 3 hours used; Gate check-in (sh2) is 6 hours -> 9 hours total.
    const overworkPlan: AgentPlan = {
      id: 'test-volunteer-hours',
      title: 'Assign Karan Mehta to 6h gate shift',
      summary: 'Would push volunteer to 9 hours',
      why: 'Test 6-hour limit',
      operations: [
        {
          type: 'assign_spare_volunteer',
          spareId: 'sp5',
          spareName: 'Karan Mehta',
          shiftId: 'sh2',
          shiftRole: 'Gate check-in',
          shiftHours: 6,
        },
      ],
      beforeAfter: [],
      passes: false,
      violations: [],
    };

    const check = validatePlan(overworkPlan, INITIAL_STATE);
    expect(check.passes).toBe(false);
    expect(
      check.violations.some((v) => v.rule === 'No double-booking of people or places')
    ).toBe(true);
  });

  it('blocks shared equipment double-booking on overlapping Day 1 hours', () => {
    const doubleBookPlan: AgentPlan = {
      id: 'test-equipment-clash',
      title: 'Book 4K Projector #1',
      summary: 'Overlaps with seeded eq1 booking (10:00–12:00)',
      why: 'Test equipment overlap',
      operations: [
        {
          type: 'book_equipment',
          equipmentName: '4K Projector #1',
          venue: 'Main Ground',
          day: 1,
          startHour: 10,
          endHour: 12,
          owner: 'Rohan Kulkarni',
        },
      ],
      beforeAfter: [],
      passes: false,
      violations: [],
    };

    const check = validatePlan(doubleBookPlan, INITIAL_STATE);
    expect(check.passes).toBe(false);
    expect(
      check.violations.some((v) => v.rule === 'No double-booking of people or places')
    ).toBe(true);
  });

  it('blocks a backup vendor that arrives after setup starts', () => {
    const lateVendorPlan: AgentPlan = {
      id: 'test-late-vendor',
      title: 'Late audio vendor',
      summary: 'Vendor arrives at 11:00 AM after 9:00 AM setup',
      why: 'Test setup arrival guard',
      operations: [
        {
          type: 'replace_vendor',
          vendorId: 'v1',
          vendorName: 'Decibel Pro Audio',
          quote: 165000,
          arrivalTimeLabel: '11:00 AM',
          arrivalHour: 11,
          setupStartHour: 9,
        },
      ],
      beforeAfter: [],
      passes: false,
      violations: [],
    };

    const check = validatePlan(lateVendorPlan, INITIAL_STATE);
    expect(check.passes).toBe(false);
    expect(check.violations.some((v) => v.rule === 'Arrive before setup starts')).toBe(true);
  });

  it('supports natural language plan creation and multi-turn conversational edits', () => {
    const reply1 = processAgentPrompt('Create a ₹6,50,000 budget plan', INITIAL_STATE, null);
    expect(reply1.plan).toBeDefined();
    expect(reply1.plan?.passes).toBe(true);

    const modTotal = modifyPendingPlanFromText(
      reply1.plan!,
      'make it ₹7,20,000',
      INITIAL_STATE
    );
    expect(modTotal?.plan).toBeDefined();
    expect(modTotal?.plan?.passes).toBe(true);

    const totalOp = modTotal?.plan?.operations.find(
      (o) => o.type === 'set_budget_allocations'
    );
    if (totalOp && totalOp.type === 'set_budget_allocations') {
      const sum = totalOp.allocations.reduce((acc, a) => acc + a.amount, 0);
      expect(sum).toBe(720000);
    }

    const modCat = modifyPendingPlanFromText(
      modTotal!.plan!,
      'set Artists to ₹1,80,000',
      INITIAL_STATE
    );
    expect(modCat?.plan).toBeDefined();
    const catOp = modCat?.plan?.operations.find((o) => o.type === 'set_budget_allocations');
    if (catOp && catOp.type === 'set_budget_allocations') {
      const artists = catOp.allocations.find((a) => a.categoryId === 'artists');
      expect(artists?.amount).toBe(180000);
    }
  });

  it('applies valid multi-operation plans atomically and creates a restorable Undo snapshot', () => {
    const budgetPlan = buildCustomBudgetPlan(650000, INITIAL_STATE);
    const exec1 = applyPlanToState(INITIAL_STATE, budgetPlan, '12:15 PM');
    expect(exec1.ok).toBe(true);
    const updatedState = exec1.state;

    expect(updatedState.festDetails.totalBudget).toBe(650000);
    const activeSum = updatedState.budgetItems.reduce(
      (sum, b) => sum + b.amounts[updatedState.activePlan],
      0
    );
    expect(activeSum).toBe(650000);
    expect(updatedState.changeHistory).toHaveLength(1);
    const undoSnap = JSON.parse(updatedState.changeHistory[0].snapshot);
    expect(undoSnap.festDetails.totalBudget).toBe(800000);

    // Multi-module operational plan: schedule slot + task + venue status
    const opsPlan: AgentPlan = {
      id: 'ops-plan-1',
      title: 'Add Day 2 keynote and mark venue Ready',
      summary: 'Adds Auditorium slot, creates setup task, updates venue status',
      why: 'Requested by organiser',
      operations: [
        {
          type: 'add_schedule_slot',
          day: 2,
          venueId: 'auditorium',
          venueName: 'Auditorium',
          title: 'Alumni Founders Panel',
          kind: 'event',
          startHour: 18,
          endHour: 20,
          expectedCrowd: 450,
        },
        {
          type: 'add_task',
          title: 'Set up podium mics in Auditorium',
          area: 'Schedule',
          owner: 'Kabir Sharma',
          due: 'Tomorrow',
          status: 'On track',
        },
        {
          type: 'update_venue_status',
          venueId: 'main-ground',
          venueName: 'Main Ground',
          status: 'Ready',
        },
      ],
      beforeAfter: [],
      passes: true,
      violations: [],
    };

    const exec2 = applyPlanToState(updatedState, opsPlan, '12:20 PM');
    expect(exec2.ok).toBe(true);
    const nextOps = exec2.state;
    expect(nextOps.scheduleSlots.length).toBe(INITIAL_STATE.scheduleSlots.length + 1);
    expect(nextOps.tasks.some((t) => t.title === 'Set up podium mics in Auditorium')).toBe(
      true
    );
    expect(nextOps.mapVenues.find((v) => v.id === 'main-ground')?.status).toBe('Ready');
    expect(nextOps.changeHistory).toHaveLength(2);
  });

  it('hydrates backend b-* IDs seamlessly and persists AI allocations & vendor swaps over HTTP', async () => {
    const db = openDatabase(':memory:');
    applySchema(db);
    seedDatabase(db);
    const app = createApp({ db, sessionSecret: 'test-agent-sync', uploadDir: 'uploads' });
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
      const cookie = loginRes.headers.get('set-cookie')?.split(';')[0] ?? '';
      expect(cookie).toContain('festpilot_session=');

      const budgetRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/budget`, {
        headers: { Cookie: cookie },
      });
      const budgetJson = (await budgetRes.json()) as {
        activePlan: 'save' | 'balanced' | 'big';
        items: typeof INITIAL_STATE.budgetItems;
      };
      // Seeded DB uses b-artists, b-security, b-reserve IDs
      const hydratedState = {
        ...INITIAL_STATE,
        activePlan: budgetJson.activePlan,
        budgetItems: budgetJson.items,
      };
      expect(findBudgetItem(hydratedState.budgetItems, 'reserve')?.id).toBe('b-reserve');

      const customPlan = buildCustomBudgetPlan(650000, hydratedState);
      expect(validatePlan(customPlan, hydratedState).passes).toBe(true);
      const allocOp = customPlan.operations.find((o) => o.type === 'set_budget_allocations');
      expect(allocOp?.type).toBe('set_budget_allocations');

      if (allocOp && allocOp.type === 'set_budget_allocations') {
        const patchRes = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/budget/allocations`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', Cookie: cookie },
          body: JSON.stringify({
            totalBudget: allocOp.totalBudget,
            updates: allocOp.allocations.map((a) => ({
              id: a.categoryId,
              category: a.categoryName,
              amount: a.amount,
            })),
          }),
        });
        expect(patchRes.status).toBe(200);
        const updatedBudget = (await patchRes.json()) as {
          totalBudgetSetting: number;
          items: typeof INITIAL_STATE.budgetItems;
        };
        expect(updatedBudget.totalBudgetSetting).toBe(650000);
        const dbSum = updatedBudget.items.reduce(
          (sum, it) => sum + it.amounts[budgetJson.activePlan],
          0
        );
        expect(dbSum).toBe(650000);
      }

      // Vendor swap endpoint persists across Budget & Vendors modules
      const vendorPatch = await fetch(`${base}/api/fests/${DEMO_FEST_ID}/vendors/v1`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({
          name: 'SoundWave Events',
          quote: 178000,
          status: 'Confirmed',
        }),
      });
      expect(vendorPatch.status).toBe(200);
      const vendorsJson = (await vendorPatch.json()) as {
        vendors: Array<{ id: string; name: string; quote: number; status: string }>;
      };
      const v1 = vendorsJson.vendors.find((v) => v.id === 'v1');
      expect(v1?.name).toBe('SoundWave Events');
      expect(v1?.quote).toBe(178000);
      expect(v1?.status).toBe('Confirmed');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });
});
