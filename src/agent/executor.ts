import type { FestState } from '../types/fest';
import {
  findBudgetItem,
  matchesBudgetCategoryKey,
  validatePlan,
  type AgentPlan,
} from './planner';

export function applyDisruptionToState(
  prev: FestState,
  caseId: 'sponsor-withdraws' | 'vendor-cancels' | 'rain-forecast',
  overrides?: { vendorName?: string; vendorQuote?: number; coverCost?: number }
): { next: FestState; what: string } | null {
  let next = { ...prev };
  let what = '';

  if (caseId === 'sponsor-withdraws') {
    what = 'Switched budget to Save Money (₹6,00,000)';
    next = {
      ...next,
      activePlan: 'save',
      whatIfDecision: 'accepted',
      festDetails: { ...next.festDetails, totalBudget: 600000 },
      sponsors: next.sponsors.map((s) =>
        s.id === 'spn2' ? { ...s, status: 'Withdrawn' } : s
      ),
      vendors: next.vendors.map((v) =>
        v.id === 'v6'
          ? { ...v, quote: 160000 }
          : v.id === 'v1'
          ? { ...v, quote: 120000 }
          : v.id === 'v2'
          ? { ...v, quote: 70000 }
          : v.id === 'v5'
          ? { ...v, quote: 30000 }
          : v.id === 'v4'
          ? { ...v, quote: 60000 }
          : v
      ),
    };
  } else if (caseId === 'vendor-cancels') {
    const stageAmt =
      findBudgetItem(next.budgetItems, 'stage')?.amounts[next.activePlan] ?? 160000;
    const chosenName = overrides?.vendorName || 'SoundWave Events';
    const chosenQuote = overrides?.vendorQuote ?? 178000;
    const extra = Math.max(0, chosenQuote - stageAmt);
    const reserveAmt =
      findBudgetItem(next.budgetItems, 'reserve')?.amounts[next.activePlan] ?? 0;
    if (extra > reserveAmt) return null;

    what = `Booked backup ${chosenName} (₹${chosenQuote.toLocaleString('en-IN')}; ₹${extra.toLocaleString('en-IN')} from Reserve)`;
    next = {
      ...next,
      vendors: next.vendors.map((v) =>
        v.id === 'v1' || v.service.toLowerCase().includes('sound')
          ? {
              ...v,
              name: chosenName,
              quote: chosenQuote,
              status: 'Confirmed',
              phone: v.backupPhone,
              contactPerson: `${chosenName} Dispatch`,
            }
          : v
      ),
      budgetItems: next.budgetItems.map((b) => {
        if (matchesBudgetCategoryKey(b, 'stage')) {
          return {
            ...b,
            amounts: { ...b.amounts, [next.activePlan]: b.amounts[next.activePlan] + extra },
          };
        }
        if (matchesBudgetCategoryKey(b, 'reserve')) {
          return {
            ...b,
            amounts: {
              ...b.amounts,
              [next.activePlan]: Math.max(0, b.amounts[next.activePlan] - extra),
            },
          };
        }
        return b;
      }),
    };
  } else if (caseId === 'rain-forecast') {
    const coverCost = overrides?.coverCost ?? 25000;
    const reserveAmt =
      findBudgetItem(next.budgetItems, 'reserve')?.amounts[next.activePlan] ?? 0;
    if (coverCost > reserveAmt) return null;

    what = `Approved Main Ground waterproof covers (₹${coverCost.toLocaleString('en-IN')} from Reserve)`;
    next = {
      ...next,
      budgetItems: next.budgetItems.map((b) => {
        if (matchesBudgetCategoryKey(b, 'logistics')) {
          return {
            ...b,
            amounts: {
              ...b.amounts,
              [next.activePlan]: b.amounts[next.activePlan] + coverCost,
            },
          };
        }
        if (matchesBudgetCategoryKey(b, 'reserve')) {
          return {
            ...b,
            amounts: {
              ...b.amounts,
              [next.activePlan]: Math.max(0, b.amounts[next.activePlan] - coverCost),
            },
          };
        }
        return b;
      }),
      mapVenues: next.mapVenues.map((mv) =>
        mv.id === 'main-ground' || mv.name.toLowerCase().includes('main ground')
          ? { ...mv, nextEvent: 'Opening concert (waterproof stage covers confirmed)' }
          : mv
      ),
      risks: next.risks.map((r) =>
        r.id === 'r5' || r.title.toLowerCase().includes('drizzle') || r.title.toLowerCase().includes('rain')
          ? { ...r, status: 'Mitigated' }
          : r
      ),
    };
  }

  return { next, what };
}

export function applyPlanToState(
  prev: FestState,
  plan: AgentPlan,
  timestampLabel: string
): { ok: boolean; state: FestState; error?: string } {
  const check = validatePlan(plan, prev);
  if (!check.passes) {
    return {
      ok: false,
      state: prev,
      error: check.violations.map((v) => `${v.rule}: ${v.detail}`).join(' '),
    };
  }

  const snapshot = JSON.stringify({ ...prev, changeHistory: [] });
  let next: FestState = { ...prev };

  for (const op of plan.operations) {
    if (op.type === 'switch_plan') {
      next = { ...next, activePlan: op.plan };
    } else if (op.type === 'set_budget_allocations') {
      next = {
        ...next,
        budgetItems: next.budgetItems.map((b) => {
          const match = op.allocations.find(
            (a) => a.categoryId === b.id || matchesBudgetCategoryKey(b, a.categoryId)
          );
          if (!match) return b;
          return { ...b, amounts: { ...b.amounts, [next.activePlan]: match.amount } };
        }),
      };
    } else if (op.type === 'adjust_budget_category') {
      next = {
        ...next,
        budgetItems: next.budgetItems.map((b) => {
          if (b.id === op.categoryId || matchesBudgetCategoryKey(b, op.categoryId)) {
            return { ...b, amounts: { ...b.amounts, [next.activePlan]: op.newAmount } };
          }
          if (op.useReserveDelta && matchesBudgetCategoryKey(b, 'reserve')) {
            return {
              ...b,
              amounts: {
                ...b.amounts,
                [next.activePlan]: Math.max(0, b.amounts[next.activePlan] - op.useReserveDelta),
              },
            };
          }
          return b;
        }),
      };
    } else if (op.type === 'add_budget_item') {
      next = {
        ...next,
        budgetItems: [
          ...next.budgetItems,
          {
            id: `b-${Date.now()}`,
            category: op.category,
            priority: op.priority,
            amounts: {
              save: Math.round(op.amount * 0.75),
              balanced: op.amount,
              big: Math.round(op.amount * 1.25),
            },
            paid: 0,
            dueDate: op.dueDate,
          },
        ],
      };
    } else if (op.type === 'add_schedule_slot') {
      next = {
        ...next,
        scheduleSlots: [
          ...next.scheduleSlots,
          {
            id: `s-${Date.now()}`,
            day: op.day,
            venueId: op.venueId,
            title: op.title,
            kind: op.kind,
            startHour: op.startHour,
            endHour: op.endHour,
            clash: false,
          },
        ],
      };
    } else if (op.type === 'move_schedule_slot') {
      next = {
        ...next,
        scheduleSlots: next.scheduleSlots.map((s) =>
          s.id === op.slotId
            ? {
                ...s,
                venueId: op.targetVenueId,
                startHour: op.startHour,
                endHour: op.endHour,
                title: s.title.replace(/^Clash:\s*/i, 'Setup: '),
                clash: false,
                clashReason: undefined,
              }
            : s
        ),
      };
    } else if (op.type === 'add_task') {
      next = {
        ...next,
        tasks: [
          {
            id: `t-${Date.now()}`,
            title: op.title,
            area: op.area,
            owner: op.owner,
            due: op.due,
            status: op.status,
          },
          ...next.tasks,
        ],
      };
    } else if (op.type === 'complete_task') {
      next = {
        ...next,
        tasks: next.tasks.map((t) => (t.id === op.taskId ? { ...t, status: 'Done' } : t)),
      };
    } else if (op.type === 'approve_item') {
      next = {
        ...next,
        approvals: next.approvals.map((a) =>
          a.id === op.approvalId ? { ...a, status: 'Approved' } : a
        ),
      };
    } else if (op.type === 'replace_vendor') {
      const stageAmt =
        findBudgetItem(next.budgetItems, 'stage')?.amounts[next.activePlan] ?? 160000;
      const extra = Math.max(0, op.quote - stageAmt);
      next = {
        ...next,
        vendors: next.vendors.map((v) =>
          v.id === op.vendorId
            ? { ...v, name: op.vendorName, quote: op.quote, status: 'Confirmed' }
            : v
        ),
        budgetItems: next.budgetItems.map((b) => {
          if (matchesBudgetCategoryKey(b, 'stage')) {
            return { ...b, amounts: { ...b.amounts, [next.activePlan]: b.amounts[next.activePlan] + extra } };
          }
          if (matchesBudgetCategoryKey(b, 'reserve')) {
            return {
              ...b,
              amounts: { ...b.amounts, [next.activePlan]: Math.max(0, b.amounts[next.activePlan] - extra) },
            };
          }
          return b;
        }),
      };
    } else if (op.type === 'add_vendor') {
      next = {
        ...next,
        vendors: [
          ...next.vendors,
          {
            id: `v-${Date.now()}`,
            name: op.name,
            service: op.service,
            quote: op.quote,
            status: 'Pending',
            deadline: op.deadline,
            backupVendor: op.backupVendor,
            backupPhone: '+91 98200 00000',
            contactPerson: op.name,
            phone: '+91 98200 00001',
            email: 'vendor@college.edu',
            draftSubject: `Quote request: ${op.service}`,
            draftBody: `Please share a quote within ₹${op.quote.toLocaleString('en-IN')}.`,
          },
        ],
      };
    } else if (op.type === 'assign_spare_volunteer') {
      const spare = next.spareVolunteers.find((s) => s.id === op.spareId);
      if (spare) {
        next = {
          ...next,
          shifts: next.shifts.map((s) =>
            s.id === op.shiftId
              ? {
                  ...s,
                  assigned: s.assigned + 1,
                  assignedVolunteers: [...s.assignedVolunteers, spare.name],
                }
              : s
          ),
          spareVolunteers: next.spareVolunteers.map((sp) =>
            sp.id === op.spareId ? { ...sp, hoursUsed: sp.hoursUsed + op.shiftHours } : sp
          ),
        };
      }
    } else if (op.type === 'add_risk') {
      next = {
        ...next,
        risks: [
          ...next.risks,
          {
            id: `r-${Date.now()}`,
            title: op.title,
            likelihood: op.likelihood,
            impact: op.impact,
            owner: op.owner,
            warningSign: op.warningSign,
            actionPlan: op.actionPlan,
            status: op.status,
          },
        ],
      };
    } else if (op.type === 'update_risk_status') {
      next = {
        ...next,
        risks: next.risks.map((r) => (r.id === op.riskId ? { ...r, status: op.status } : r)),
      };
    } else if (op.type === 'update_venue_status') {
      next = {
        ...next,
        mapVenues: next.mapVenues.map((v) =>
          v.id === op.venueId
            ? {
                ...v,
                status: op.status,
                problemNote: op.status === 'Problem' ? op.problemNote || v.problemNote : undefined,
              }
            : v
        ),
      };
    } else if (op.type === 'book_equipment') {
      next = {
        ...next,
        equipmentBookings: [
          ...next.equipmentBookings,
          {
            id: `eq-${Date.now()}`,
            equipmentName: op.equipmentName,
            venue: op.venue,
            day: op.day,
            startHour: op.startHour,
            endHour: op.endHour,
            owner: op.owner,
          },
        ],
      };
    } else if (op.type === 'update_fest_details') {
      next = {
        ...next,
        festDetails: {
          ...next.festDetails,
          ...(op.name ? { name: op.name } : {}),
          ...(op.expectedCrowd ? { expectedCrowd: op.expectedCrowd } : {}),
          ...(op.totalBudget ? { totalBudget: op.totalBudget } : {}),
        },
      };
    } else if (op.type === 'apply_disruption_case') {
      const res = applyDisruptionToState(next, op.caseId, {
        vendorName: op.vendorName,
        vendorQuote: op.vendorQuote,
        coverCost: op.coverCost,
      });
      if (!res) {
        return { ok: false, state: prev, error: 'Insufficient Reserve to apply option.' };
      }
      next = res.next;
    }
  }

  return {
    ok: true,
    state: {
      ...next,
      changeHistory: [
        {
          id: `ch-${Date.now()}`,
          timestamp: timestampLabel,
          who: prev.userName,
          what: plan.title,
          why: plan.why,
          snapshot,
        },
        ...next.changeHistory,
      ],
    },
  };
}
