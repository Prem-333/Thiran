import type {
  BudgetLineItem,
  FestState,
  MapVenue,
  PriorityKind,
  RiskStatus,
  ScheduleDay,
  TaskItem,
  VenueStatus,
} from '../types/fest';
import { formatINR } from '../utils/format';
import type { RuleViolation } from './rules';
import type { AgentCaseId } from './scenarios';

export type BudgetCategoryKey =
  | 'artists'
  | 'stage'
  | 'food'
  | 'security'
  | 'marketing'
  | 'logistics'
  | 'reserve';

export function matchesBudgetCategoryKey(
  item: Pick<BudgetLineItem, 'id' | 'category'>,
  keyOrId: string
): boolean {
  const k = keyOrId.toLowerCase();
  const id = item.id.toLowerCase();
  const cat = item.category.toLowerCase();
  if (id === k || id === `b-${k}` || `b-${id}` === k) return true;
  if (k === 'artists' || k.includes('artist')) return cat.includes('artist');
  if (k === 'stage' || k.includes('stage') || k.includes('sound'))
    return cat.includes('stage') || cat.includes('sound');
  if (k === 'food' || k.includes('food') || k.includes('hospitality'))
    return cat.includes('food') || cat.includes('hospitality');
  if (k === 'security' || k.includes('security') || k.includes('medical') || k.includes('safety'))
    return cat.includes('security') || cat.includes('medical');
  if (k === 'marketing' || k.includes('market')) return cat.includes('market');
  if (k === 'logistics' || k.includes('logistic')) return cat.includes('logistic');
  if (k === 'reserve' || k.includes('reserve')) return cat.includes('reserve');
  return cat === k;
}

export function findBudgetItem(
  items: BudgetLineItem[],
  keyOrId: string
): BudgetLineItem | undefined {
  return items.find((item) => matchesBudgetCategoryKey(item, keyOrId));
}

export function findVenueByRef(venues: MapVenue[], idOrName: string): MapVenue | undefined {
  const q = idOrName.toLowerCase();
  return venues.find(
    (v) =>
      v.id === idOrName ||
      v.id.toLowerCase() === q ||
      v.name.toLowerCase() === q ||
      v.name.toLowerCase().includes(q)
  );
}

export type PlannedOperation =
  | { type: 'switch_plan'; plan: 'save' | 'balanced' | 'big' }
  | {
      type: 'set_budget_allocations';
      totalBudget: number;
      allocations: Array<{ categoryId: string; categoryName: string; amount: number }>;
    }
  | {
      type: 'adjust_budget_category';
      categoryId: string;
      categoryName: string;
      newAmount: number;
      useReserveDelta?: number;
    }
  | {
      type: 'add_budget_item';
      category: string;
      priority: PriorityKind;
      amount: number;
      dueDate: string;
    }
  | {
      type: 'add_schedule_slot';
      day: ScheduleDay;
      venueId: string;
      venueName: string;
      title: string;
      kind: 'event' | 'setup';
      startHour: number;
      endHour: number;
      expectedCrowd?: number;
    }
  | {
      type: 'move_schedule_slot';
      slotId: string;
      slotTitle: string;
      targetVenueId: string;
      targetVenueName: string;
      startHour: number;
      endHour: number;
      expectedCrowd?: number;
    }
  | {
      type: 'add_task';
      title: string;
      area: string;
      owner: string;
      due: string;
      status: TaskItem['status'];
    }
  | { type: 'complete_task'; taskId: string; taskTitle: string }
  | { type: 'approve_item'; approvalId: string; title: string }
  | {
      type: 'replace_vendor';
      vendorId: string;
      vendorName: string;
      quote: number;
      arrivalTimeLabel?: string;
      arrivalHour?: number;
      setupStartHour?: number;
    }
  | {
      type: 'add_vendor';
      name: string;
      service: string;
      quote: number;
      deadline: string;
      backupVendor: string;
    }
  | {
      type: 'assign_spare_volunteer';
      spareId: string;
      spareName: string;
      shiftId: string;
      shiftRole: string;
      shiftHours: number;
    }
  | {
      type: 'add_risk';
      title: string;
      likelihood: number;
      impact: number;
      owner: string;
      warningSign: string;
      actionPlan: string;
      status: RiskStatus;
    }
  | { type: 'update_risk_status'; riskId: string; title: string; status: RiskStatus }
  | {
      type: 'update_venue_status';
      venueId: string;
      venueName: string;
      status: VenueStatus;
      problemNote?: string;
    }
  | {
      type: 'book_equipment';
      equipmentName: string;
      venue: string;
      day: ScheduleDay;
      startHour: number;
      endHour: number;
      owner: string;
    }
  | {
      type: 'update_fest_details';
      name?: string;
      expectedCrowd?: number;
      totalBudget?: number;
    }
  | {
      type: 'apply_disruption_case';
      caseId: AgentCaseId;
      vendorName?: string;
      vendorQuote?: number;
      coverCost?: number;
    };

export interface PlanPreviewRow {
  label: string;
  before: string;
  after: string;
  change: string;
  tone: 'green' | 'amber' | 'red' | 'neutral';
}

export interface AgentPlan {
  id: string;
  title: string;
  summary: string;
  why: string;
  operations: PlannedOperation[];
  beforeAfter: PlanPreviewRow[];
  passes: boolean;
  violations: RuleViolation[];
  messageRecipient?: string;
  messageDraft?: string;
  editableField?: {
    kind: 'total_budget' | 'vendor_quote' | 'cover_cost' | 'category_amount' | 'slot_hours';
    label: string;
    value: number;
    secondaryValue?: number;
  };
}

export function validatePlan(plan: AgentPlan, state: FestState): {
  passes: boolean;
  violations: RuleViolation[];
} {
  const violations: RuleViolation[] = [];
  const reserveBase =
    findBudgetItem(state.budgetItems, 'reserve')?.amounts[state.activePlan] ?? 0;
  const securityBase =
    findBudgetItem(state.budgetItems, 'security')?.amounts[state.activePlan] ?? 80000;
  const totalBase = state.budgetItems.reduce((s, b) => s + b.amounts[state.activePlan], 0);

  let reserveRemaining = reserveBase;

  for (const op of plan.operations) {
    if (op.type === 'set_budget_allocations') {
      const sec = op.allocations.find(
        (a) =>
          a.categoryId === 'security' ||
          a.categoryId === 'b-security' ||
          a.categoryName.toLowerCase().includes('security')
      );
      const res = op.allocations.find(
        (a) =>
          a.categoryId === 'reserve' ||
          a.categoryId === 'b-reserve' ||
          a.categoryName.toLowerCase().includes('reserve')
      );
      const minSec = Math.min(80000, securityBase);
      if (sec && sec.amount < minSec) {
        violations.push({
          rule: 'Never cut safety or medical spending',
          detail: `Security & medical (${formatINR(sec.amount)}) cannot go below ${formatINR(minSec)}.`,
        });
      }
      if (res && res.amount < Math.round(op.totalBudget * 0.1)) {
        violations.push({
          rule: 'Stay within the budget',
          detail: `Reserve (${formatINR(res.amount)}) must be at least 10% (${formatINR(Math.round(op.totalBudget * 0.1))}).`,
        });
      }
      const sum = op.allocations.reduce((s, a) => s + a.amount, 0);
      if (sum > op.totalBudget) {
        violations.push({
          rule: 'Stay within the budget',
          detail: `Allocated ${formatINR(sum)} exceeds target ${formatINR(op.totalBudget)}.`,
        });
      }
    }

    if (op.type === 'adjust_budget_category') {
      const isSecurity =
        op.categoryId === 'security' ||
        op.categoryId === 'b-security' ||
        op.categoryName.toLowerCase().includes('security');
      if (isSecurity && op.newAmount < securityBase) {
        violations.push({
          rule: 'Never cut safety or medical spending',
          detail: `Cannot reduce Security & medical below ${formatINR(securityBase)}.`,
        });
      }
      if (op.newAmount < 0) {
        violations.push({
          rule: 'Stay within the budget',
          detail: `${op.categoryName} cannot be negative.`,
        });
      }
      if (op.useReserveDelta && op.useReserveDelta > reserveRemaining) {
        violations.push({
          rule: 'Stay within the budget',
          detail: `Needs ${formatINR(op.useReserveDelta)} from Reserve, but only ${formatINR(reserveRemaining)} is available.`,
        });
      }
      if (op.useReserveDelta) {
        reserveRemaining -= op.useReserveDelta;
      }
    }

    if (op.type === 'add_budget_item') {
      if (op.amount > reserveRemaining) {
        violations.push({
          rule: 'Stay within the budget',
          detail: `New item ${formatINR(op.amount)} exceeds available Reserve (${formatINR(reserveRemaining)}).`,
        });
      }
    }

    if (op.type === 'add_schedule_slot' || op.type === 'move_schedule_slot') {
      const venueId = op.type === 'add_schedule_slot' ? op.venueId : op.targetVenueId;
      const venue = state.mapVenues.find((v) => v.id === venueId);
      const day = op.type === 'add_schedule_slot' ? op.day : 1;
      const crowd = op.expectedCrowd ?? 0;

      if (op.endHour <= op.startHour || op.startHour < 9 || op.endHour > 21) {
        violations.push({
          rule: 'No double-booking of people or places',
          detail: `Time ${op.startHour}:00–${op.endHour}:00 must stay within 9:00 AM – 9:00 PM.`,
        });
      }
      if (venue && crowd > venue.capacity) {
        violations.push({
          rule: 'Never exceed venue capacity',
          detail: `${venue.name} max capacity is ${venue.capacity.toLocaleString('en-IN')}, below ${crowd.toLocaleString('en-IN')}.`,
        });
      }
      const ignoreSlotId = op.type === 'move_schedule_slot' ? op.slotId : null;
      const clash = state.scheduleSlots.find(
        (s) =>
          s.id !== ignoreSlotId &&
          s.day === day &&
          s.venueId === venueId &&
          op.startHour < s.endHour &&
          op.endHour > s.startHour
      );
      if (clash) {
        violations.push({
          rule: 'No double-booking of people or places',
          detail: `${venue?.name || venueId} is already booked for "${clash.title}" (${clash.startHour}:00–${clash.endHour}:00).`,
        });
      }
    }

    if (op.type === 'replace_vendor') {
      const stageCap =
        findBudgetItem(state.budgetItems, 'stage')?.amounts[state.activePlan] ?? 160000;
      const extra = Math.max(0, op.quote - stageCap);
      if (extra > reserveRemaining) {
        violations.push({
          rule: 'Stay within the budget',
          detail: `${op.vendorName} needs ${formatINR(extra)} from Reserve, above ${formatINR(reserveRemaining)} available.`,
        });
      }
      if (
        op.arrivalHour !== undefined &&
        op.setupStartHour !== undefined &&
        op.arrivalHour > op.setupStartHour
      ) {
        violations.push({
          rule: 'Arrive before setup starts',
          detail: `${op.vendorName} arrives at ${op.arrivalTimeLabel}, after ${op.setupStartHour}:00 AM setup starts.`,
        });
      }
    }

    if (op.type === 'assign_spare_volunteer') {
      const spare = state.spareVolunteers.find((s) => s.id === op.spareId);
      const shift = state.shifts.find((s) => s.id === op.shiftId);
      if (spare && spare.hoursUsed + op.shiftHours > 6) {
        violations.push({
          rule: 'No double-booking of people or places',
          detail: `${spare.name} would reach ${spare.hoursUsed + op.shiftHours} hrs (max 6 hrs/day).`,
        });
      }
      if (shift && shift.assigned >= shift.required) {
        violations.push({
          rule: 'No double-booking of people or places',
          detail: `${shift.role} is already full (${shift.assigned}/${shift.required}).`,
        });
      }
    }

    if (op.type === 'book_equipment') {
      const eqConflict = state.equipmentBookings.find(
        (eq) =>
          eq.equipmentName === op.equipmentName &&
          eq.day === op.day &&
          op.startHour < eq.endHour &&
          op.endHour > eq.startHour
      );
      if (eqConflict) {
        violations.push({
          rule: 'No double-booking of people or places',
          detail: `${op.equipmentName} is already booked at ${eqConflict.venue} on Day ${eqConflict.day} (${eqConflict.startHour}:00–${eqConflict.endHour}:00).`,
        });
      }
    }

    if (op.type === 'apply_disruption_case') {
      if (op.caseId === 'vendor-cancels') {
        const stageCap =
          findBudgetItem(state.budgetItems, 'stage')?.amounts[state.activePlan] ?? 160000;
        const quote = op.vendorQuote ?? 178000;
        const extra = Math.max(0, quote - stageCap);
        if (extra > reserveRemaining) {
          violations.push({
            rule: 'Stay within the budget',
            detail: `Extra ${formatINR(extra)} exceeds available Reserve (${formatINR(reserveRemaining)}).`,
          });
        }
      }
      if (op.caseId === 'rain-forecast') {
        const cost = op.coverCost ?? 25000;
        if (cost > reserveRemaining) {
          violations.push({
            rule: 'Stay within the budget',
            detail: `Cover cost ${formatINR(cost)} exceeds available Reserve (${formatINR(reserveRemaining)}).`,
          });
        }
      }
      if (op.caseId === 'sponsor-withdraws' && totalBase < 600000) {
        violations.push({
          rule: 'Stay within the budget',
          detail: 'Budget is already at or below ₹6,00,000.',
        });
      }
    }
  }

  return {
    passes: violations.length === 0,
    violations,
  };
}

/**
 * Generates a custom rupee-exact budget plan respecting the Safety floor (>= ₹80,000)
 * and 10% emergency Reserve floor, scaled proportionally across remaining categories.
 */
export function buildCustomBudgetPlan(targetTotal: number, state: FestState): AgentPlan {
  const cleanTotal = Math.max(200000, Math.round(targetTotal / 1000) * 1000);
  const currentTotal = state.budgetItems.reduce((s, b) => s + b.amounts[state.activePlan], 0);
  const securityFloor = Math.max(
    80000,
    Math.round((cleanTotal * 0.1) / 1000) * 1000
  );
  const reserveFloor = Math.max(
    Math.round((cleanTotal * 0.1) / 1000) * 1000,
    Math.min(80000, Math.round(cleanTotal * 0.12))
  );

  // Remaining distributable pool across Artists, Stage, Food, Marketing, Logistics
  const flexPool = Math.max(0, cleanTotal - securityFloor - reserveFloor);
  const weights: Array<{ id: string; name: string; weight: number }> = [
    { id: 'artists', name: 'Artists', weight: 0.375 },
    { id: 'stage', name: 'Stage, sound and light', weight: 0.25 },
    { id: 'food', name: 'Food and hospitality', weight: 0.15625 },
    { id: 'logistics', name: 'Logistics', weight: 0.125 },
    { id: 'marketing', name: 'Marketing', weight: 0.09375 },
  ];

  const allocations: Array<{ categoryId: string; categoryName: string; amount: number }> = [];
  let runningFlex = 0;

  weights.forEach((w, idx) => {
    if (idx === weights.length - 1) {
      allocations.push({
        categoryId: w.id,
        categoryName: w.name,
        amount: Math.max(0, flexPool - runningFlex),
      });
    } else {
      const amt = Math.round((flexPool * w.weight) / 1000) * 1000;
      runningFlex += amt;
      allocations.push({
        categoryId: w.id,
        categoryName: w.name,
        amount: amt,
      });
    }
  });

  allocations.push({
    categoryId: 'security',
    categoryName: 'Security and medical',
    amount: securityFloor,
  });
  allocations.push({
    categoryId: 'reserve',
    categoryName: 'Reserve',
    amount: cleanTotal - runningFlex - allocations[weights.length - 1].amount - securityFloor,
  });

  // Sort back in canonical seed order and preserve exact matching IDs from live state
  const order = ['artists', 'stage', 'food', 'security', 'marketing', 'logistics', 'reserve'];
  allocations.sort((a, b) => order.indexOf(a.categoryId) - order.indexOf(b.categoryId));

  const resolvedAllocations = allocations.map((a) => {
    const matched = findBudgetItem(state.budgetItems, a.categoryId);
    return {
      categoryId: matched?.id ?? a.categoryId,
      categoryName: matched?.category ?? a.categoryName,
      amount: a.amount,
      key: a.categoryId,
    };
  });

  const beforeAfter: PlanPreviewRow[] = resolvedAllocations.map((a) => {
    const prevAmt =
      findBudgetItem(state.budgetItems, a.key)?.amounts[state.activePlan] ?? 0;
    const delta = a.amount - prevAmt;
    return {
      label: a.categoryName,
      before: formatINR(prevAmt),
      after: formatINR(a.amount),
      change: delta === 0 ? 'Unchanged' : formatINR(delta, true),
      tone:
        a.key === 'security' || a.key === 'reserve'
          ? 'green'
          : delta < 0
          ? 'amber'
          : delta > 0
          ? 'green'
          : 'neutral',
    };
  });

  const draftPlan: AgentPlan = {
    id: `plan-${Date.now()}`,
    title: `Custom budget plan (${formatINR(cleanTotal)})`,
    summary: `Built a ${formatINR(cleanTotal)} allocation protecting Security (${formatINR(securityFloor)}) and Reserve (${formatINR(allocations.find((x) => x.categoryId === 'reserve')!.amount)}).`,
    why: `Organiser requested a ${formatINR(cleanTotal)} budget plan (from ${formatINR(currentTotal)}).`,
    operations: [
      {
        type: 'set_budget_allocations',
        totalBudget: cleanTotal,
        allocations: resolvedAllocations.map(({ categoryId, categoryName, amount }) => ({
          categoryId,
          categoryName,
          amount,
        })),
      },
      {
        type: 'update_fest_details',
        totalBudget: cleanTotal,
      },
    ],
    beforeAfter,
    passes: true,
    violations: [],
    messageRecipient: 'Ananya Nair & Category Leads',
    messageDraft: `Team — Updated ${state.festDetails.name} budget plan to ${formatINR(cleanTotal)}. Security (${formatINR(securityFloor)}) and Reserve remain protected. Review your updated category caps on FestPilot Budget.`,
    editableField: {
      kind: 'total_budget',
      label: 'Target total budget (₹)',
      value: cleanTotal,
    },
  };

  const check = validatePlan(draftPlan, state);
  return { ...draftPlan, ...check };
}
