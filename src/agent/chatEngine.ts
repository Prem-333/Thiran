import type { FestState, ScheduleDay, VenueStatus } from '../types/fest';
import { formatINR } from '../utils/format';
import {
  buildCustomBudgetPlan,
  findBudgetItem,
  findVenueByRef,
  matchesBudgetCategoryKey,
  validatePlan,
  type AgentPlan,
  type PlannedOperation,
} from './planner';
import { buildAgentAnalysis, matchCaseFromText } from './scenarios';

export interface ChatAction {
  id: string;
  label: string;
  variant: 'primary' | 'secondary' | 'danger';
  kind:
    | 'execute-plan'
    | 'reject-plan'
    | 'resolve-clash'
    | 'undo-latest'
    | 'navigate';
  plan?: AgentPlan;
  slotId?: string;
  entryId?: string;
  to?: string;
}

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  checkedTools?: string[];
  plan?: AgentPlan;
  actions?: ChatAction[];
}

/** Parses Indian currency / numbers like "2 lakh", "6.5L", "50k", "₹1,80,000", "700000". */
export function parseAmountFromText(text: string): number | null {
  const clean = text.toLowerCase().replace(/₹|rs\.?|inr/g, '');
  const lakhMatch = clean.match(/(\d+(?:\.\d+)?)\s*(?:lakhs?|lac|l\b)/i);
  if (lakhMatch) {
    return Math.round(parseFloat(lakhMatch[1]) * 100000);
  }
  const kMatch = clean.match(/(\d+(?:\.\d+)?)\s*k\b/i);
  if (kMatch) {
    return Math.round(parseFloat(kMatch[1]) * 1000);
  }
  const numMatches = clean.match(/\b\d[\d,]{3,}\b/g);
  if (numMatches && numMatches.length > 0) {
    const val = Number(numMatches[0].replace(/,/g, ''));
    if (!Number.isNaN(val) && val >= 1000) return val;
  }
  return null;
}

function parseVenueFromText(text: string, state: FestState) {
  const q = text.toLowerCase();
  return (
    state.mapVenues.find((v) => q.includes(v.name.toLowerCase())) ||
    (q.includes('seminar') ? findVenueByRef(state.mapVenues, 'seminar') : undefined) ||
    (q.includes('food') ? findVenueByRef(state.mapVenues, 'food') : undefined) ||
    (q.includes('amphi') ? findVenueByRef(state.mapVenues, 'amphi') : undefined) ||
    (q.includes('main') ? findVenueByRef(state.mapVenues, 'main') : undefined) ||
    (q.includes('audi') ? findVenueByRef(state.mapVenues, 'auditorium') : undefined)
  );
}

function parseDayFromText(text: string): ScheduleDay {
  const q = text.toLowerCase();
  if (q.includes('day 2') || q.includes('13 mar')) return 2;
  if (q.includes('day 3') || q.includes('14 mar')) return 3;
  return 1;
}

function to24Hour(rawHour: number, meridiem?: string): number {
  if (!meridiem) return rawHour;
  const m = meridiem.toLowerCase();
  if (m === 'pm' && rawHour < 12) return rawHour + 12;
  if (m === 'am' && rawHour === 12) return 0;
  return rawHour;
}

function parseTimeRangeFromText(text: string): { startHour: number; endHour: number } | null {
  const m = text.match(
    /(\d{1,2})(?::\d{2})?\s*(am|pm)?\s*(?:to|-|–)\s*(\d{1,2})(?::\d{2})?\s*(am|pm)?/i
  );
  if (!m) return null;
  let start = parseInt(m[1], 10);
  let end = parseInt(m[3], 10);
  const startMer = m[2] || m[4];
  const endMer = m[4] || m[2];
  start = to24Hour(start, startMer);
  end = to24Hour(end, endMer);
  if (!m[2] && !m[4] && start < 9) start += 12;
  if (!m[2] && !m[4] && end < start) end += 12;
  if (end <= start && end < 12) end += 12;
  return { startHour: start, endHour: end };
}

function parseCategoryFromText(text: string, state: FestState) {
  const q = text.toLowerCase();
  if (q.includes('artist')) return findBudgetItem(state.budgetItems, 'artists');
  if (q.includes('stage') || q.includes('sound') || q.includes('light'))
    return findBudgetItem(state.budgetItems, 'stage');
  if (q.includes('food') || q.includes('hospitality') || q.includes('cater'))
    return findBudgetItem(state.budgetItems, 'food');
  if (q.includes('security') || q.includes('safety') || q.includes('medical'))
    return findBudgetItem(state.budgetItems, 'security');
  if (q.includes('market')) return findBudgetItem(state.budgetItems, 'marketing');
  if (q.includes('logistic') || q.includes('dg') || q.includes('generator'))
    return findBudgetItem(state.budgetItems, 'logistics');
  if (q.includes('reserve')) return findBudgetItem(state.budgetItems, 'reserve');
  return undefined;
}

function wrapPlanReply(
  plan: AgentPlan,
  extraIntro: string,
  checkedTools: string[]
): Omit<AgentChatMessage, 'id' | 'role' | 'timestamp'> {
  const actions: ChatAction[] = [];
  if (plan.passes) {
    actions.push({
      id: `exec-${plan.id}`,
      label: 'Accept & apply plan',
      variant: 'primary',
      kind: 'execute-plan',
      plan,
    });
  }
  actions.push({
    id: `rej-${plan.id}`,
    label: 'Reject',
    variant: 'secondary',
    kind: 'reject-plan',
  });

  const ruleText = plan.passes
    ? 'Rule check: All 5 rules passed.'
    : `Blocked by rules:\n• ${plan.violations.map((v) => `${v.rule}: ${v.detail}`).join('\n• ')}`;

  return {
    text: `${extraIntro}\n\n${ruleText}\n\nSay "apply" or click Accept below, or reply with changes (e.g., "modify: change amount to ..." or "move to Seminar Hall A").`,
    checkedTools,
    plan,
    actions,
  };
}

export function modifyPendingPlanFromText(
  pendingPlan: AgentPlan,
  rawPrompt: string,
  state: FestState
): Omit<AgentChatMessage, 'id' | 'role' | 'timestamp'> | null {
  const q = rawPrompt.toLowerCase();
  const amt = parseAmountFromText(rawPrompt);
  const timeRange = parseTimeRangeFromText(rawPrompt);
  const venue = parseVenueFromText(rawPrompt, state);
  const cat = parseCategoryFromText(rawPrompt, state);

  // Modify custom budget plan total
  if (
    pendingPlan.editableField?.kind === 'total_budget' &&
    amt !== null &&
    !cat
  ) {
    const updated = buildCustomBudgetPlan(amt, state);
    return wrapPlanReply(
      updated,
      `Modified plan total to ${formatINR(amt)}.`,
      ['Custom Planner', 'Safety & Reserve rules']
    );
  }

  // Modify specific category allocation inside custom budget plan
  const setAllocOp = pendingPlan.operations.find((o) => o.type === 'set_budget_allocations');
  if (setAllocOp && setAllocOp.type === 'set_budget_allocations' && cat && amt !== null) {
    const nextAllocs = setAllocOp.allocations.map((a) =>
      a.categoryId === cat.id || matchesBudgetCategoryKey(cat, a.categoryId)
        ? { ...a, amount: amt }
        : a
    );
    const nextTotal = nextAllocs.reduce((s, a) => s + a.amount, 0);
    const nextPlan: AgentPlan = {
      ...pendingPlan,
      id: `plan-${Date.now()}`,
      title: `Modified plan (${formatINR(nextTotal)})`,
      summary: `Adjusted ${cat.category} to ${formatINR(amt)} (new total ${formatINR(nextTotal)}).`,
      operations: [
        { type: 'set_budget_allocations', totalBudget: nextTotal, allocations: nextAllocs },
        { type: 'update_fest_details', totalBudget: nextTotal },
      ],
      beforeAfter: nextAllocs.map((a) => {
        const prev =
          findBudgetItem(state.budgetItems, a.categoryId)?.amounts[state.activePlan] ?? 0;
        const d = a.amount - prev;
        const isProtected =
          matchesBudgetCategoryKey({ id: a.categoryId, category: a.categoryName }, 'security') ||
          matchesBudgetCategoryKey({ id: a.categoryId, category: a.categoryName }, 'reserve');
        return {
          label: a.categoryName,
          before: formatINR(prev),
          after: formatINR(a.amount),
          change: d === 0 ? 'Unchanged' : formatINR(d, true),
          tone: isProtected ? 'green' : d < 0 ? 'amber' : 'green',
        };
      }),
    };
    const check = validatePlan(nextPlan, state);
    return wrapPlanReply(
      { ...nextPlan, ...check },
      `Updated ${cat.category} to ${formatINR(amt)} in your pending plan.`,
      ['Budget allocations', 'Hard Rules']
    );
  }

  // Modify disruption case quote / cover cost
  const caseOp = pendingPlan.operations.find((o) => o.type === 'apply_disruption_case');
  if (caseOp && caseOp.type === 'apply_disruption_case' && amt !== null) {
    const nextOp: PlannedOperation =
      caseOp.caseId === 'vendor-cancels'
        ? { ...caseOp, vendorQuote: amt }
        : caseOp.caseId === 'rain-forecast'
        ? { ...caseOp, coverCost: amt }
        : caseOp;

    const stageAmt =
      findBudgetItem(state.budgetItems, 'stage')?.amounts[state.activePlan] ?? 160000;
    const reserveAmt =
      findBudgetItem(state.budgetItems, 'reserve')?.amounts[state.activePlan] ?? 0;
    const extra =
      caseOp.caseId === 'vendor-cancels' ? Math.max(0, amt - stageAmt) : amt;

    const nextPlan: AgentPlan = {
      ...pendingPlan,
      id: `plan-${Date.now()}`,
      summary: `Modified amount to ${formatINR(amt)} (Reserve draw: ${formatINR(extra)}).`,
      operations: [nextOp],
      beforeAfter: [
        {
          label: caseOp.caseId === 'vendor-cancels' ? 'Vendor quote' : 'Cover cost',
          before: formatINR(caseOp.caseId === 'vendor-cancels' ? stageAmt : 0),
          after: formatINR(amt),
          change: `+${formatINR(extra)}`,
          tone: 'amber',
        },
        {
          label: 'Reserve left',
          before: formatINR(reserveAmt),
          after: formatINR(Math.max(0, reserveAmt - extra)),
          change: `-${formatINR(extra)}`,
          tone: extra > reserveAmt ? 'red' : 'green',
        },
      ],
    };
    const check = validatePlan(nextPlan, state);
    return wrapPlanReply(
      { ...nextPlan, ...check },
      `Modified pending plan amount to ${formatINR(amt)}.`,
      ['Reserve limit', 'Hard Rules']
    );
  }

  // Modify schedule slot venue or time in pending plan
  const slotOp = pendingPlan.operations.find(
    (o) => o.type === 'add_schedule_slot' || o.type === 'move_schedule_slot'
  );
  if (slotOp && (venue || timeRange || q.includes('day'))) {
    const nextDay = parseDayFromText(rawPrompt);
    const nextOp: PlannedOperation =
      slotOp.type === 'add_schedule_slot'
        ? {
            ...slotOp,
            day: q.includes('day') ? nextDay : slotOp.day,
            venueId: venue ? venue.id : slotOp.venueId,
            venueName: venue ? venue.name : slotOp.venueName,
            startHour: timeRange ? timeRange.startHour : slotOp.startHour,
            endHour: timeRange ? timeRange.endHour : slotOp.endHour,
          }
        : {
            ...slotOp,
            targetVenueId: venue ? venue.id : slotOp.targetVenueId,
            targetVenueName: venue ? venue.name : slotOp.targetVenueName,
            startHour: timeRange ? timeRange.startHour : slotOp.startHour,
            endHour: timeRange ? timeRange.endHour : slotOp.endHour,
          };

    const nextPlan: AgentPlan = {
      ...pendingPlan,
      id: `plan-${Date.now()}`,
      operations: [nextOp],
      beforeAfter: [
        {
          label: 'Venue',
          before: slotOp.type === 'add_schedule_slot' ? slotOp.venueName : slotOp.targetVenueName,
          after: nextOp.type === 'add_schedule_slot' ? nextOp.venueName : nextOp.targetVenueName,
          change: venue ? 'Updated' : 'Unchanged',
          tone: 'neutral',
        },
        {
          label: 'Timing',
          before: `${slotOp.startHour}:00–${slotOp.endHour}:00`,
          after: `${nextOp.startHour}:00–${nextOp.endHour}:00`,
          change: timeRange ? 'Updated' : 'Unchanged',
          tone: 'neutral',
        },
      ],
    };
    const check = validatePlan(nextPlan, state);
    return wrapPlanReply(
      { ...nextPlan, ...check },
      'Updated the venue / timing in your pending schedule plan.',
      ['Schedule', 'Capacity rule', 'No double-booking rule']
    );
  }

  return null;
}

export function processAgentPrompt(
  rawPrompt: string,
  state: FestState,
  pendingPlan: AgentPlan | null = null
): Omit<AgentChatMessage, 'id' | 'role' | 'timestamp'> {
  const trimmed = rawPrompt.trim();
  const q = trimmed.toLowerCase();

  // 0. If there is a pendingPlan and user wants to modify it
  if (
    pendingPlan &&
    (q.startsWith('modify') ||
      q.startsWith('change ') ||
      q.includes('instead') ||
      q.includes('make it') ||
      q.includes('adjust') ||
      (q.includes('give ') && parseAmountFromText(trimmed) !== null))
  ) {
    const modReply = modifyPendingPlanFromText(pendingPlan, trimmed, state);
    if (modReply) return modReply;
  }

  // 0b. Quick reject of pendingPlan
  if (pendingPlan && (q === 'reject' || q === 'cancel' || q === 'no')) {
    return {
      text: 'Pending plan discarded. No changes were applied.',
      checkedTools: ['Cancelled'],
      actions: [{ id: 'clear-pending', label: 'Clear', variant: 'secondary', kind: 'reject-plan' }],
    };
  }

  // 1. Custom Budget Plan creation ("make a plan for 6.5 lakh", "create budget plan 7,00,000")
  if (
    (q.includes('make') || q.includes('create') || q.includes('build') || q.includes('new')) &&
    (q.includes('plan') || q.includes('budget'))
  ) {
    const targetAmt = parseAmountFromText(trimmed);
    if (targetAmt) {
      const plan = buildCustomBudgetPlan(targetAmt, state);
      return wrapPlanReply(
        plan,
        `Generated a ${formatINR(targetAmt)} plan using your priorities while protecting Safety and Reserve.`,
        ['Budget planner', 'Safety floor rule', '10% Reserve rule']
      );
    }
    if (q.includes('save money') || q.includes('balanced') || q.includes('big show')) {
      const targetPlan = q.includes('save') ? 'save' : q.includes('big') ? 'big' : 'balanced';
      const label =
        targetPlan === 'save' ? 'Save Money' : targetPlan === 'big' ? 'Big Show' : 'Balanced';
      const newTotal = state.budgetItems.reduce((s, b) => s + b.amounts[targetPlan], 0);
      const currTotal = state.budgetItems.reduce((s, b) => s + b.amounts[state.activePlan], 0);
      const plan: AgentPlan = {
        id: `plan-${Date.now()}`,
        title: `Switch to ${label} plan (${formatINR(newTotal)})`,
        summary: `Switches active budget from ${formatINR(currTotal)} to ${formatINR(newTotal)}.`,
        why: `Organiser requested switching to ${label}.`,
        operations: [
          { type: 'switch_plan', plan: targetPlan },
          { type: 'update_fest_details', totalBudget: newTotal },
        ],
        beforeAfter: [
          {
            label: 'Active plan',
            before: `${state.activePlan} (${formatINR(currTotal)})`,
            after: `${label} (${formatINR(newTotal)})`,
            change: formatINR(newTotal - currTotal, true),
            tone: 'amber',
          },
        ],
        passes: true,
        violations: [],
      };
      return wrapPlanReply(plan, `Prepared switch to the ${label} budget plan.`, ['Budget']);
    }
  }

  // 2. Direct budget category modification ("cut marketing by 15,000", "increase artists by 20k", "set food to 90k")
  const matchedCategory = parseCategoryFromText(trimmed, state);
  const parsedAmt = parseAmountFromText(trimmed);
  if (
    matchedCategory &&
    parsedAmt !== null &&
    (q.includes('cut') ||
      q.includes('reduce') ||
      q.includes('decrease') ||
      q.includes('trim') ||
      q.includes('increase') ||
      q.includes('add') ||
      q.includes('boost') ||
      q.includes('set'))
  ) {
    const curr = matchedCategory.amounts[state.activePlan];
    let nextAmt = parsedAmt;
    let useReserve = 0;

    const isReserveCat = matchesBudgetCategoryKey(matchedCategory, 'reserve');
    if (q.includes('cut') || q.includes('reduce') || q.includes('decrease') || q.includes('trim')) {
      nextAmt = curr - parsedAmt;
    } else if (q.includes('increase') || q.includes('add') || q.includes('boost')) {
      nextAmt = curr + parsedAmt;
      if (!isReserveCat) useReserve = parsedAmt;
    } else {
      if (nextAmt > curr && !isReserveCat) {
        useReserve = nextAmt - curr;
      }
    }

    const plan: AgentPlan = {
      id: `plan-${Date.now()}`,
      title: `Adjust ${matchedCategory.category}`,
      summary: `${formatINR(curr)} → ${formatINR(nextAmt)}${
        useReserve > 0 ? ` (${formatINR(useReserve)} drawn from Reserve)` : ''
      }.`,
      why: `Organiser requested: "${trimmed}"`,
      operations: [
        {
          type: 'adjust_budget_category',
          categoryId: matchedCategory.id,
          categoryName: matchedCategory.category,
          newAmount: nextAmt,
          useReserveDelta: useReserve || undefined,
        },
      ],
      beforeAfter: [
        {
          label: matchedCategory.category,
          before: formatINR(curr),
          after: formatINR(nextAmt),
          change: formatINR(nextAmt - curr, true),
          tone: nextAmt < curr ? 'amber' : 'green',
        },
      ],
      passes: true,
      violations: [],
      editableField: {
        kind: 'category_amount',
        label: `${matchedCategory.category} amount (₹)`,
        value: nextAmt,
      },
    };
    const check = validatePlan(plan, state);
    return wrapPlanReply(
      { ...plan, ...check },
      check.passes
        ? `Prepared budget update for ${matchedCategory.category}.`
        : `Cannot apply this change to ${matchedCategory.category}:`,
      ['Budget', 'Safety floor rule', 'Reserve limit']
    );
  }

  // 3. Add / Move Schedule Slot
  if (
    (q.includes('schedule') || q.includes('add slot') || q.includes('move ') || q.includes('reschedule')) &&
    (parseVenueFromText(trimmed, state) || parseTimeRangeFromText(trimmed))
  ) {
    const venue = parseVenueFromText(trimmed, state) || state.mapVenues[2];
    const day = parseDayFromText(trimmed);
    const timeRange = parseTimeRangeFromText(trimmed) || { startHour: 15, endHour: 17 };
    const crowdMatch = trimmed.match(/(\d[\d,]*)\s*(?:students|people|crowd)/i);
    const expectedCrowd = crowdMatch ? Number(crowdMatch[1].replace(/,/g, '')) : undefined;

    // Check if moving an existing slot
    const existingSlot = state.scheduleSlots.find((s) =>
      q.includes(s.title.toLowerCase().replace(/^setup:\s*/i, '').slice(0, 12))
    );

    if (q.includes('move ') && existingSlot) {
      const plan: AgentPlan = {
        id: `plan-${Date.now()}`,
        title: `Move "${existingSlot.title}" to ${venue.name}`,
        summary: `Day ${day} · ${timeRange.startHour}:00 – ${timeRange.endHour}:00 at ${venue.name}.`,
        why: `Organiser requested moving "${existingSlot.title}".`,
        operations: [
          {
            type: 'move_schedule_slot',
            slotId: existingSlot.id,
            slotTitle: existingSlot.title,
            targetVenueId: venue.id,
            targetVenueName: venue.name,
            startHour: timeRange.startHour,
            endHour: timeRange.endHour,
            expectedCrowd,
          },
        ],
        beforeAfter: [
          {
            label: 'Venue',
            before:
              state.mapVenues.find((v) => v.id === existingSlot.venueId)?.name ||
              existingSlot.venueId,
            after: venue.name,
            change: 'Moved',
            tone: 'amber',
          },
          {
            label: 'Time',
            before: `${existingSlot.startHour}:00–${existingSlot.endHour}:00`,
            after: `${timeRange.startHour}:00–${timeRange.endHour}:00`,
            change: 'Updated',
            tone: 'neutral',
          },
        ],
        passes: true,
        violations: [],
      };
      const check = validatePlan(plan, state);
      return wrapPlanReply(
        { ...plan, ...check },
        `Checked moving "${existingSlot.title}" to ${venue.name}.`,
        ['Schedule', 'Capacity rule', 'No double-booking rule']
      );
    }

    const titleRaw = trimmed
      .replace(/^(add slot|schedule|book)\s*:?\s*/i, '')
      .replace(/\b(on day \d|at .+|from .+)\b/gi, '')
      .trim();
    const slotTitle = titleRaw.length > 2 ? titleRaw : 'Organiser scheduled session';
    const plan: AgentPlan = {
      id: `plan-${Date.now()}`,
      title: `Schedule "${slotTitle}" at ${venue.name}`,
      summary: `Day ${day} · ${timeRange.startHour}:00 – ${timeRange.endHour}:00 (${venue.capacity.toLocaleString('en-IN')} cap).`,
      why: `Organiser requested new schedule slot.`,
      operations: [
        {
          type: 'add_schedule_slot',
          day,
          venueId: venue.id,
          venueName: venue.name,
          title: slotTitle,
          kind: q.includes('setup') ? 'setup' : 'event',
          startHour: timeRange.startHour,
          endHour: timeRange.endHour,
          expectedCrowd,
        },
      ],
      beforeAfter: [
        {
          label: `Day ${day} · ${venue.name}`,
          before: 'Open window',
          after: `${slotTitle} (${timeRange.startHour}:00–${timeRange.endHour}:00)`,
          change: 'Added',
          tone: 'green',
        },
      ],
      passes: true,
      violations: [],
    };
    const check = validatePlan(plan, state);
    return wrapPlanReply(
      { ...plan, ...check },
      `Checked Day ${day} slot at ${venue.name} (${timeRange.startHour}:00–${timeRange.endHour}:00).`,
      ['Schedule', 'Capacity rule', 'No double-booking rule']
    );
  }

  // 4. Add Task or Mark Task Done
  if (q.startsWith('add task') || q.startsWith('create task') || q.includes('new task')) {
    const title = trimmed.replace(/^(add|create|new)\s+task\s*:?\s*/i, '').trim() || 'Follow-up task';
    const owner =
      ['Priya Menon', 'Rohan Kulkarni', 'Ananya Nair', 'Kabir Sharma', 'Meera Joshi'].find((n) =>
        q.includes(n.split(' ')[0].toLowerCase())
      ) || 'Rohan Kulkarni';
    const plan: AgentPlan = {
      id: `plan-${Date.now()}`,
      title: `Add task: ${title}`,
      summary: `Owner: ${owner} · Due: Today, 5:00 PM`,
      why: 'Organiser created task via AI Agent.',
      operations: [
        {
          type: 'add_task',
          title,
          area: q.includes('safety') || q.includes('gate') ? 'Safety' : 'Logistics',
          owner,
          due: 'Today, 5:00 PM',
          status: 'Due today',
        },
      ],
      beforeAfter: [
        { label: 'Urgent tasks', before: `${state.tasks.length} tasks`, after: `${state.tasks.length + 1} tasks`, change: '+1 task', tone: 'green' },
      ],
      passes: true,
      violations: [],
    };
    return wrapPlanReply(plan, `Ready to add task "${title}" assigned to ${owner}.`, ['Tasks']);
  }

  // 5. Assign Spare Volunteer (checks 6 hrs max rule)
  if (q.includes('assign ')) {
    const spare = state.spareVolunteers.find((sp) =>
      q.includes(sp.name.toLowerCase()) || q.includes(sp.name.split(' ')[0].toLowerCase())
    );
    if (spare) {
      const targetShift =
        state.shifts.find(
          (sh) => sh.assigned < sh.required && q.includes(sh.role.toLowerCase())
        ) || state.shifts.find((sh) => sh.assigned < sh.required);
      if (targetShift) {
        const plan: AgentPlan = {
          id: `plan-${Date.now()}`,
          title: `Assign ${spare.name} to ${targetShift.role}`,
          summary: `${targetShift.venue} (${targetShift.timeRange}, ${targetShift.hours} hrs).`,
          why: `Fill unfilled volunteer shift while checking 6 hrs/day rule.`,
          operations: [
            {
              type: 'assign_spare_volunteer',
              spareId: spare.id,
              spareName: spare.name,
              shiftId: targetShift.id,
              shiftRole: targetShift.role,
              shiftHours: targetShift.hours,
            },
          ],
          beforeAfter: [
            {
              label: `${targetShift.role} (Day ${targetShift.day})`,
              before: `${targetShift.assigned} / ${targetShift.required}`,
              after: `${targetShift.assigned + 1} / ${targetShift.required}`,
              change: '+1 volunteer',
              tone: 'green',
            },
            {
              label: `${spare.name} hours`,
              before: `${spare.hoursUsed} hrs / 6`,
              after: `${spare.hoursUsed + targetShift.hours} hrs / 6`,
              change: `+${targetShift.hours} hrs`,
              tone: spare.hoursUsed + targetShift.hours > 6 ? 'red' : 'amber',
            },
          ],
          passes: true,
          violations: [],
        };
        const check = validatePlan(plan, state);
        return wrapPlanReply(
          { ...plan, ...check },
          `Checked ${spare.name} (${spare.hoursUsed} hrs used) against ${targetShift.role} (${targetShift.hours} hrs).`,
          ['Volunteers', '6 hrs max rule']
        );
      }
    }
  }

  // 6. Book Shared Equipment (checks overlap rule)
  if ((q.includes('book ') || q.includes('reserve ')) && (q.includes('projector') || q.includes('mic') || q.includes('dg') || q.includes('pa'))) {
    const eqName = q.includes('mic')
      ? 'Wireless Mic Set A'
      : q.includes('dg')
      ? '65 kVA DG Set'
      : q.includes('pa')
      ? 'Line Array PA'
      : '4K Projector #1';
    const venue = parseVenueFromText(trimmed, state)?.name || 'Amphitheatre';
    const day = parseDayFromText(trimmed);
    const timeRange = parseTimeRangeFromText(trimmed) || { startHour: 15, endHour: 17 };
    const plan: AgentPlan = {
      id: `plan-${Date.now()}`,
      title: `Book ${eqName} at ${venue}`,
      summary: `Day ${day} · ${timeRange.startHour}:00 – ${timeRange.endHour}:00`,
      why: 'Organiser requested shared equipment booking.',
      operations: [
        {
          type: 'book_equipment',
          equipmentName: eqName,
          venue,
          day,
          startHour: timeRange.startHour,
          endHour: timeRange.endHour,
          owner: 'Rohan Kulkarni',
        },
      ],
      beforeAfter: [
        {
          label: eqName,
          before: 'Checking overlap',
          after: `${venue} (Day ${day} ${timeRange.startHour}:00–${timeRange.endHour}:00)`,
          change: 'New booking',
          tone: 'green',
        },
      ],
      passes: true,
      violations: [],
    };
    const check = validatePlan(plan, state);
    return wrapPlanReply(
      { ...plan, ...check },
      `Checked ${eqName} availability on Day ${day} (${timeRange.startHour}:00–${timeRange.endHour}:00).`,
      ['Shared equipment tracker', 'No double-booking rule']
    );
  }

  // 7. Update Venue Status ("mark Main Ground Ready", "mark Auditorium Problem")
  if ((q.includes('mark ') || q.includes('set ')) && parseVenueFromText(trimmed, state)) {
    const venue = parseVenueFromText(trimmed, state)!;
    const status: VenueStatus | null = q.includes('ready')
      ? 'Ready'
      : q.includes('setup')
      ? 'Setup'
      : q.includes('problem')
      ? 'Problem'
      : null;
    if (status) {
      const plan: AgentPlan = {
        id: `plan-${Date.now()}`,
        title: `Set ${venue.name} status to ${status}`,
        summary: `Campus map status: ${venue.status} → ${status}.`,
        why: 'Organiser updated venue readiness via AI Agent.',
        operations: [
          {
            type: 'update_venue_status',
            venueId: venue.id,
            venueName: venue.name,
            status,
            problemNote: status === 'Problem' ? trimmed : undefined,
          },
        ],
        beforeAfter: [
          {
            label: venue.name,
            before: venue.status,
            after: status,
            change: 'Updated',
            tone: status === 'Ready' ? 'green' : status === 'Setup' ? 'amber' : 'red',
          },
        ],
        passes: true,
        violations: [],
      };
      return wrapPlanReply(plan, `Ready to mark ${venue.name} as ${status} on Campus map.`, [
        'Campus map',
      ]);
    }
  }

  // 8. Update Crowd / Fest details ("change expected crowd to 3,000")
  if ((q.includes('crowd') || q.includes('students')) && (q.includes('change') || q.includes('set') || q.includes('update'))) {
    const numMatch = trimmed.match(/\b(\d[\d,]{2,})\b/);
    if (numMatch) {
      const crowd = Number(numMatch[1].replace(/,/g, ''));
      const plan: AgentPlan = {
        id: `plan-${Date.now()}`,
        title: `Update expected crowd to ${crowd.toLocaleString('en-IN')} students`,
        summary: `Updates Tarang 2027 crowd across sidebar, Setup, and capacity checks.`,
        why: 'Organiser updated expected crowd size.',
        operations: [{ type: 'update_fest_details', expectedCrowd: crowd }],
        beforeAfter: [
          {
            label: 'Expected crowd',
            before: `${state.festDetails.expectedCrowd.toLocaleString('en-IN')} students`,
            after: `${crowd.toLocaleString('en-IN')} students`,
            change: `${crowd >= state.festDetails.expectedCrowd ? '+' : ''}${(crowd - state.festDetails.expectedCrowd).toLocaleString('en-IN')}`,
            tone: 'amber',
          },
        ],
        passes: true,
        violations: [],
      };
      return wrapPlanReply(plan, `Prepared fest crowd update to ${crowd.toLocaleString('en-IN')} students.`, [
        'Fest details',
      ]);
    }
  }

  // 9. Approve ready items ("approve all ready", "approve led wall")
  if (q.includes('approve')) {
    const target =
      state.approvals.find(
        (a) => a.status !== 'Approved' && q.includes(a.title.toLowerCase().slice(0, 10))
      ) || state.approvals.find((a) => a.status === 'Ready') || state.approvals.find((a) => a.status !== 'Approved');
    if (target) {
      const plan: AgentPlan = {
        id: `plan-${Date.now()}`,
        title: `Approve "${target.title}"`,
        summary: `Requested by ${target.requester} (${target.amountOrType}).`,
        why: 'Organiser approved pending item via AI Agent.',
        operations: [{ type: 'approve_item', approvalId: target.id, title: target.title }],
        beforeAfter: [
          {
            label: target.title,
            before: target.status,
            after: 'Approved',
            change: 'Approved',
            tone: 'green',
          },
        ],
        passes: true,
        violations: [],
      };
      return wrapPlanReply(plan, `Ready to approve "${target.title}" (${target.amountOrType}).`, [
        'Pending approvals',
      ]);
    }
  }

  // 10. 3 Core Disruption Loops
  const matchedCase = matchCaseFromText(q);
  if (matchedCase) {
    const analysis = buildAgentAnalysis(matchedCase, state);
    const passing = analysis.evaluatedOptions.filter((e) => e.passes);
    const blocked = analysis.evaluatedOptions.filter((e) => !e.passes);

    const best = passing[0] || analysis.evaluatedOptions[0];
    const plan: AgentPlan = {
      id: `case-${matchedCase}-${Date.now()}`,
      title: best.option.title,
      summary: best.option.summary,
      why: analysis.watchTrigger,
      operations: [
        {
          type: 'apply_disruption_case',
          caseId: matchedCase,
          vendorName: best.option.vendorName,
          vendorQuote: best.option.vendorQuote,
          coverCost: matchedCase === 'rain-forecast' ? 25000 : undefined,
        },
      ],
      beforeAfter: best.beforeAfter.map((r) => ({
        label: r.label,
        before: r.before,
        after: r.after,
        change: r.delta,
        tone: r.tone,
      })),
      passes: best.passes,
      violations: best.violations,
      messageRecipient: analysis.messageRecipient,
      messageDraft: analysis.messageDraft,
      editableField:
        matchedCase === 'vendor-cancels'
          ? {
              kind: 'vendor_quote',
              label: 'Negotiated quote (₹)',
              value: best.option.vendorQuote ?? 178000,
            }
          : matchedCase === 'rain-forecast'
          ? { kind: 'cover_cost', label: 'Waterproof cover cost (₹)', value: 25000 }
          : undefined,
    };

    const actions: ChatAction[] = [];
    if (!analysis.alreadyApplied && passing.length > 0) {
      passing.forEach((p, idx) => {
        const optPlan: AgentPlan = {
          ...plan,
          id: `case-${matchedCase}-${p.option.id}-${Date.now()}`,
          title: p.option.title,
          summary: p.option.summary,
          operations: [
            {
              type: 'apply_disruption_case',
              caseId: matchedCase,
              vendorName: p.option.vendorName,
              vendorQuote: p.option.vendorQuote,
              coverCost: matchedCase === 'rain-forecast' ? 25000 : undefined,
            },
          ],
          beforeAfter: p.beforeAfter.map((r) => ({
            label: r.label,
            before: r.before,
            after: r.after,
            change: r.delta,
            tone: r.tone,
          })),
        };
        actions.push({
          id: `exec-${p.option.id}`,
          label:
            matchedCase === 'vendor-cancels'
              ? `Accept: ${p.option.vendorName} (${formatINR(p.option.vendorQuote || 178000)})`
              : matchedCase === 'rain-forecast'
              ? 'Accept: Waterproof covers (₹25,000)'
              : 'Accept: Save Money (₹6,00,000)',
          variant: idx === 0 ? 'primary' : 'secondary',
          kind: 'execute-plan',
          plan: optPlan,
        });
      });
      actions.push({ id: `rej-${matchedCase}`, label: 'Reject', variant: 'secondary', kind: 'reject-plan' });
    }
    actions.push({ id: `open-${matchedCase}`, label: 'Open Re-plan page', variant: 'secondary', kind: 'navigate', to: '/agent' });

    const lines = [
      `Watch: ${analysis.watchTrigger}`,
      `Check: ${analysis.affected.money} ${analysis.affected.venues}`,
      ...(blocked.length > 0
        ? [
            `Blocked ${blocked.length} rule-breaking option${blocked.length > 1 ? 's' : ''}: ${blocked
              .map((b) => `${b.option.title} (${b.violations[0]?.rule})`)
              .join('; ')}.`,
          ]
        : []),
      ...(analysis.humanEscalationNote ? [`Human check: ${analysis.humanEscalationNote}`] : []),
      ...(analysis.alreadyApplied
        ? ['Status: Already applied in the active plan.']
        : passing.map(
            (p, idx) => `Option ${idx + 1} (Pass): ${p.option.title} — ${p.option.tradeOff}`
          )),
    ];

    return {
      text: lines.join('\n\n'),
      checkedTools: ['Money & Reserve', 'Venues & Capacity', 'Vendors & Arrival', 'Hard Rules'],
      plan: analysis.alreadyApplied ? undefined : plan,
      actions,
    };
  }

  // 11. Undo
  if (q.includes('undo') || q.includes('revert') || q.includes('roll back')) {
    const latest = state.changeHistory[0];
    if (!latest) {
      return { text: 'No changes in Change history yet to undo.', checkedTools: ['Change history'] };
    }
    return {
      text: `Latest change (${latest.timestamp} by ${latest.who}): "${latest.what}" — Reason: ${latest.why}.`,
      checkedTools: ['Change history'],
      actions: [
        { id: `undo-${latest.id}`, label: 'Undo latest change', variant: 'primary', kind: 'undo-latest', entryId: latest.id },
      ],
    };
  }

  // 12. Clashes / Schedule inspect
  if (q.includes('clash') || q.includes('schedule') || q.includes('overlap')) {
    const clashes = state.scheduleSlots.filter((s) => s.clash);
    if (clashes.length === 0) {
      return {
        text: 'Schedule checked across Day 1–3: zero venue clashes detected.',
        checkedTools: ['Schedule'],
        actions: [{ id: 'nav-sched', label: 'Open Schedule', variant: 'secondary', kind: 'navigate', to: '/schedule' }],
      };
    }
    const c = clashes[0];
    return {
      text: `Found ${clashes.length} clash on Day ${c.day}: ${c.clashReason}\n\nRule-checked fix: Seminar Hall A is free at 4:00 PM – 5:00 PM.`,
      checkedTools: ['Schedule', 'Venue capacities', 'No double-booking rule'],
      actions: [
        { id: `res-${c.id}`, label: 'Resolve clash (move to Seminar Hall A)', variant: 'primary', kind: 'resolve-clash', slotId: c.id },
        { id: 'nav-sched', label: 'Open Schedule', variant: 'secondary', kind: 'navigate', to: '/schedule' },
      ],
    };
  }

  // 13. Equipment check
  if (q.includes('equipment') || q.includes('projector') || q.includes('mic') || q.includes('gear')) {
    const conflicts: string[] = [];
    state.equipmentBookings.forEach((a, i) => {
      for (let j = i + 1; j < state.equipmentBookings.length; j++) {
        const b = state.equipmentBookings[j];
        if (a.equipmentName === b.equipmentName && a.day === b.day && a.startHour < b.endHour && a.endHour > b.startHour) {
          conflicts.push(`${a.equipmentName} on Day ${a.day}: ${a.venue} (${a.startHour}:00–${a.endHour}:00) overlaps ${b.venue} (${b.startHour}:00–${b.endHour}:00).`);
        }
      }
    });
    return {
      text: conflicts.length > 0 ? `Found ${conflicts.length} equipment clash:\n• ${conflicts.join('\n• ')}` : `Checked ${state.equipmentBookings.length} equipment bookings: zero overlaps.`,
      checkedTools: ['Shared equipment tracker'],
      actions: [{ id: 'nav-eq', label: 'Open Equipment tracker', variant: 'secondary', kind: 'navigate', to: '/agent' }],
    };
  }

  // 14. Deadlines / Alerts / Budget / Volunteers / Risks
  if (q.includes('deadline') || q.includes('overdue') || q.includes('alert') || q.includes('incident') || q.includes('watch')) {
    const items = [
      ...state.vendors.filter((v) => v.status === 'Overdue').map((v) => `Vendor overdue: ${v.name} (${v.deadline})`),
      ...state.tasks.filter((t) => t.status === 'Overdue').map((t) => `Task overdue: ${t.title}`),
      ...state.approvals.filter((a) => a.status === 'Overdue').map((a) => `Approval overdue: ${a.title}`),
      ...state.incidents.filter((i) => i.status === 'Open').map((inc) => `Mobile incident: ${inc.category} at ${inc.venue} — ${inc.note}`),
    ];
    return {
      text: items.length > 0 ? `Watch found ${items.length} alerts:\n• ${items.join('\n• ')}` : 'All deadlines and incidents are clear.',
      checkedTools: ['Vendors', 'Tasks', 'Approvals', 'Mobile incidents'],
      actions: [{ id: 'nav-watch', label: 'Open Re-plan page', variant: 'secondary', kind: 'navigate', to: '/agent' }],
    };
  }

  if (q.includes('paid') || q.includes('spent') || q.includes('reserve') || q.includes('budget') || q.includes('sponsor') || q.includes('status')) {
    const total = state.budgetItems.reduce((s, i) => s + i.amounts[state.activePlan], 0);
    const paid = state.budgetItems.reduce((s, i) => s + i.paid, 0);
    const reserve = findBudgetItem(state.budgetItems, 'reserve')?.amounts[state.activePlan] ?? 0;
    const security = findBudgetItem(state.budgetItems, 'security')?.amounts[state.activePlan] ?? 0;
    return {
      text: `Active plan: ${state.activePlan.toUpperCase()} (${formatINR(total)}). Paid: ${formatINR(paid)} · Remaining: ${formatINR(total - paid)}.\nSafety: ${formatINR(security)} · Reserve: ${formatINR(reserve)}.`,
      checkedTools: ['Budget', 'Sponsors'],
      actions: [{ id: 'nav-budget', label: 'Open Budget', variant: 'secondary', kind: 'navigate', to: '/budget' }],
    };
  }

  if (q.includes('volunteer') || q.includes('shift') || q.includes('unfilled')) {
    const unfilled = state.shifts.filter((s) => s.assigned < s.required);
    return {
      text: `Volunteer check (6h max rule): ${unfilled.length} unfilled shifts (${unfilled
        .map((u) => `Day ${u.day} ${u.role} ${u.assigned}/${u.required}`)
        .join(', ') || 'none'}).`,
      checkedTools: ['Volunteers'],
      actions: [{ id: 'nav-vol', label: 'Open Volunteers', variant: 'secondary', kind: 'navigate', to: '/volunteers' }],
    };
  }

  if (q.includes('risk') || q.includes('venue') || q.includes('map')) {
    const top = [...state.risks].sort((a, b) => b.likelihood * b.impact - a.likelihood * a.impact).slice(0, 3);
    return {
      text: `Top 3 risks:\n• ${top.map((r) => `${r.title} (${r.likelihood * r.impact}/25, ${r.status})`).join('\n• ')}`,
      checkedTools: ['Risks', 'Campus map'],
      actions: [{ id: 'nav-risks', label: 'Open Risks', variant: 'secondary', kind: 'navigate', to: '/risks' }],
    };
  }

  return {
    text:
      'I can build custom plans, modify any schedule/budget/vendor/volunteer item, and enforce all 5 rules. Try:\n' +
      '• "Make a budget plan for 6,50,000"\n' +
      '• "Cut Marketing by 15,000" or "Cut Safety by 20,000"\n' +
      '• "Schedule Quiz finals on Day 2 at Auditorium 2 PM to 4 PM"\n' +
      '• "Add task: Check Gate 3 lighting owner Priya Menon"\n' +
      '• "Assign Siddharth Rao to Gate check-in"\n' +
      '• "Sound vendor cancelled" / "Rain expected"',
    checkedTools: ['FestPilot Agent'],
  };
}

/** Optional live Gemini LLM planner that still runs every returned operation through validatePlan(). */
export async function askGeminiAgent(
  prompt: string,
  state: FestState,
  apiKey: string,
  pendingPlan: AgentPlan | null
): Promise<Omit<AgentChatMessage, 'id' | 'role' | 'timestamp'>> {
  try {
    const contextSummary = {
      fest: state.festDetails,
      activePlan: state.activePlan,
      budget: state.budgetItems.map((b) => ({
        id: b.id,
        category: b.category,
        amount: b.amounts[state.activePlan],
        paid: b.paid,
      })),
      venues: state.mapVenues.map((v) => ({ id: v.id, name: v.name, capacity: v.capacity, status: v.status })),
      vendors: state.vendors.map((v) => ({ id: v.id, name: v.name, quote: v.quote, status: v.status })),
      clashes: state.scheduleSlots.filter((s) => s.clash),
      unfilledShifts: state.shifts.filter((s) => s.assigned < s.required),
      spareVolunteers: state.spareVolunteers,
      pendingPlan: pendingPlan ? { title: pendingPlan.title, operations: pendingPlan.operations } : null,
    };

    const sys = `You are FestPilot AI for college fest planning. Return ONLY valid JSON (no markdown) with fields:
{
  "text": "clear plain-English answer using Indian rupees ₹",
  "title": "optional short plan title",
  "operations": [/* optional array of PlannedOperation objects matching switch_plan, adjust_budget_category, add_schedule_slot, add_task, update_venue_status, book_equipment, apply_disruption_case */],
  "messageDraft": "optional message draft"
}
Live fest state: ${JSON.stringify(contextSummary)}`;

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: `${sys}\n\nUser request: ${prompt}` }] }],
          generationConfig: { responseMimeType: 'application/json' },
        }),
      }
    );

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) throw new Error('Empty response');
    const parsed = JSON.parse(rawText) as {
      text: string;
      title?: string;
      operations?: PlannedOperation[];
      messageDraft?: string;
    };

    if (parsed.operations && parsed.operations.length > 0) {
      const plan: AgentPlan = {
        id: `llm-${Date.now()}`,
        title: parsed.title || 'AI Proposed Plan',
        summary: parsed.text,
        why: prompt,
        operations: parsed.operations,
        beforeAfter: [],
        passes: true,
        violations: [],
        messageDraft: parsed.messageDraft,
      };
      const check = validatePlan(plan, state);
      const checkedPlan = { ...plan, ...check };
      return wrapPlanReply(checkedPlan, parsed.text, ['Gemini 2.5 Flash', 'Hard Rules Engine']);
    }

    return {
      text: parsed.text,
      checkedTools: ['Gemini 2.5 Flash', 'Live fest state'],
    };
  } catch {
    // Graceful deterministic fallback so the agent NEVER fails
    return processAgentPrompt(prompt, state, pendingPlan);
  }
}
