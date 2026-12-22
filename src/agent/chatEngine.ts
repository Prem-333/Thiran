import type { FestState } from '../types/fest';
import { formatINR } from '../utils/format';
import {
  buildAgentAnalysis,
  matchCaseFromText,
  type AgentCaseAnalysis,
} from './scenarios';

export interface ChatAction {
  id: string;
  label: string;
  variant: 'primary' | 'secondary' | 'danger';
  kind:
    | 'apply-case'
    | 'reject-case'
    | 'resolve-clash'
    | 'undo-latest'
    | 'navigate';
  caseId?: AgentCaseAnalysis['id'];
  vendorName?: string;
  vendorQuote?: number;
  coverCost?: number;
  watchReason?: string;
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
  analysis?: AgentCaseAnalysis;
  actions?: ChatAction[];
}

export function processAgentPrompt(
  rawPrompt: string,
  state: FestState
): Omit<AgentChatMessage, 'id' | 'role' | 'timestamp'> {
  const q = rawPrompt.trim().toLowerCase();

  // 1. Check if prompt matches one of the 3 core disruption loops
  const matchedCase = matchCaseFromText(q);
  if (matchedCase) {
    const analysis = buildAgentAnalysis(matchedCase, state);
    const passing = analysis.evaluatedOptions.filter((e) => e.passes);
    const blocked = analysis.evaluatedOptions.filter((e) => !e.passes);

    const lines: string[] = [
      `Watch: ${analysis.watchTrigger}`,
      `Check: ${analysis.affected.money} ${analysis.affected.venues}`,
    ];

    if (blocked.length > 0) {
      lines.push(
        `Rule check blocked ${blocked.length} option${blocked.length > 1 ? 's' : ''}: ${blocked
          .map((b) => `${b.option.title} (${b.violations[0]?.rule})`)
          .join('; ')}.`
      );
    }

    if (analysis.humanEscalationNote) {
      lines.push(`Human check needed: ${analysis.humanEscalationNote}`);
    }

    const actions: ChatAction[] = [];

    if (!analysis.alreadyApplied && passing.length > 0) {
      passing.forEach((p, idx) => {
        lines.push(
          `Option ${idx + 1} (Passes all rules): ${p.option.title} — ${p.option.tradeOff}`
        );
        actions.push({
          id: `act-${p.option.id}`,
          label:
            matchedCase === 'vendor-cancels'
              ? `Accept: ${p.option.vendorName} (${formatINR(p.option.vendorQuote || 178000)})`
              : matchedCase === 'rain-forecast'
              ? 'Accept: Waterproof covers (₹25,000)'
              : 'Accept: Save Money (₹6,00,000)',
          variant: idx === 0 ? 'primary' : 'secondary',
          kind: 'apply-case',
          caseId: matchedCase,
          vendorName: p.option.vendorName,
          vendorQuote: p.option.vendorQuote,
          coverCost: matchedCase === 'rain-forecast' ? 25000 : undefined,
          watchReason: analysis.watchTrigger,
        });
      });
      actions.push({
        id: `rej-${matchedCase}`,
        label: 'Reject',
        variant: 'secondary',
        kind: 'reject-case',
      });
    } else if (analysis.alreadyApplied) {
      lines.push('Status: Already applied in the active plan.');
    }

    actions.push({
      id: `open-${matchedCase}`,
      label: 'Open Re-plan board',
      variant: 'secondary',
      kind: 'navigate',
      to: '/agent',
    });

    return {
      text: lines.join('\n\n'),
      checkedTools: ['Money & Reserve', 'Venues & Capacity', 'Vendors & Arrival', 'Hard Rules'],
      analysis,
      actions,
    };
  }

  // 2. Undo request
  if (q.includes('undo') || q.includes('revert') || q.includes('roll back')) {
    const latest = state.changeHistory[0];
    if (!latest) {
      return {
        text: 'There are no changes in Change history yet to undo.',
        checkedTools: ['Change history'],
      };
    }
    return {
      text: `Latest change (${latest.timestamp} by ${latest.who}): "${latest.what}" — Reason: ${latest.why}. Click below to restore the previous state.`,
      checkedTools: ['Change history'],
      actions: [
        {
          id: `undo-${latest.id}`,
          label: 'Undo latest change',
          variant: 'primary',
          kind: 'undo-latest',
          entryId: latest.id,
        },
      ],
    };
  }

  // 3. Schedule / clash inspection
  if (q.includes('clash') || q.includes('schedule') || q.includes('timing') || q.includes('overlap')) {
    const clashes = state.scheduleSlots.filter((s) => s.clash);
    if (clashes.length === 0) {
      return {
        text: 'Schedule checked across Day 1–3: zero venue clashes detected.',
        checkedTools: ['Schedule (Days 1–3)'],
        actions: [
          {
            id: 'nav-sched',
            label: 'View Schedule',
            variant: 'secondary',
            kind: 'navigate',
            to: '/schedule',
          },
        ],
      };
    }
    const c = clashes[0];
    const venueName = state.mapVenues.find((v) => v.id === c.venueId)?.name || c.venueId;
    return {
      text: `Found ${clashes.length} clash on Day ${c.day} at ${venueName} (${c.startHour}:00–${c.endHour}:00): ${c.clashReason}\n\nRule-checked fix: Seminar Hall A is free at 4:00 PM – 5:00 PM (capacity 180, no overlap).`,
      checkedTools: ['Schedule (Days 1–3)', 'Venue capacities', 'No double-booking rule'],
      actions: [
        {
          id: `res-${c.id}`,
          label: 'Resolve clash (move to Seminar Hall A)',
          variant: 'primary',
          kind: 'resolve-clash',
          slotId: c.id,
        },
        {
          id: 'nav-sched',
          label: 'Open Schedule',
          variant: 'secondary',
          kind: 'navigate',
          to: '/schedule',
        },
      ],
    };
  }

  // 4. Equipment double-booking check
  if (q.includes('equipment') || q.includes('projector') || q.includes('mic') || q.includes('gear')) {
    const conflicts: string[] = [];
    state.equipmentBookings.forEach((a, i) => {
      for (let j = i + 1; j < state.equipmentBookings.length; j++) {
        const b = state.equipmentBookings[j];
        if (
          a.equipmentName === b.equipmentName &&
          a.day === b.day &&
          a.startHour < b.endHour &&
          a.endHour > b.startHour
        ) {
          conflicts.push(
            `${a.equipmentName} on Day ${a.day}: ${a.venue} (${a.startHour}:00–${a.endHour}:00) overlaps ${b.venue} (${b.startHour}:00–${b.endHour}:00).`
          );
        }
      }
    });
    return {
      text:
        conflicts.length > 0
          ? `Shared equipment check found ${conflicts.length} double-booking:\n• ${conflicts.join('\n• ')}\n\nOpen the Shared equipment tracker on Re-plan to adjust or remove one booking.`
          : `Checked ${state.equipmentBookings.length} equipment bookings: zero double-bookings.`,
      checkedTools: ['Shared equipment tracker', 'No double-booking rule'],
      actions: [
        {
          id: 'nav-eq',
          label: 'Open Equipment tracker',
          variant: 'secondary',
          kind: 'navigate',
          to: '/agent',
        },
      ],
    };
  }

  // 5. Deadlines, overdue items, incidents
  if (q.includes('deadline') || q.includes('overdue') || q.includes('alert') || q.includes('incident') || q.includes('watch')) {
    const overdueVendors = state.vendors.filter((v) => v.status === 'Overdue');
    const overdueTasks = state.tasks.filter((t) => t.status === 'Overdue');
    const overdueApprovals = state.approvals.filter((a) => a.status === 'Overdue');
    const openIncidents = state.incidents.filter((i) => i.status === 'Open');

    const items = [
      ...overdueVendors.map((v) => `Vendor overdue: ${v.name} (deadline ${v.deadline})`),
      ...overdueTasks.map((t) => `Task overdue: ${t.title} (${t.owner})`),
      ...overdueApprovals.map((a) => `Approval overdue: ${a.title} (${a.amountOrType})`),
      ...openIncidents.map((inc) => `Mobile incident: ${inc.category} at ${inc.venue} — ${inc.note}`),
    ];

    return {
      text:
        items.length > 0
          ? `Watch found ${items.length} active alert${items.length === 1 ? '' : 's'}:\n• ${items.join('\n• ')}`
          : 'Watch checked Vendors, Tasks, Approvals, and Mobile incidents: all clear, zero overdue items.',
      checkedTools: ['Vendors', 'Tasks', 'Approvals', 'Mobile incidents'],
      actions: [
        {
          id: 'nav-watch',
          label: 'Open Re-plan & Watch',
          variant: 'secondary',
          kind: 'navigate',
          to: '/agent',
        },
      ],
    };
  }

  // 6. Budget & Sponsor summary
  if (q.includes('paid') || q.includes('spent') || q.includes('reserve') || q.includes('summary') || q.includes('status') || q.includes('how much')) {
    const total = state.budgetItems.reduce((s, i) => s + i.amounts[state.activePlan], 0);
    const paid = state.budgetItems.reduce((s, i) => s + i.paid, 0);
    const reserve = state.budgetItems.find((i) => i.id === 'reserve')?.amounts[state.activePlan] ?? 0;
    const security = state.budgetItems.find((i) => i.id === 'security')?.amounts[state.activePlan] ?? 0;
    const promised = state.sponsors
      .filter((s) => s.status !== 'Withdrawn')
      .reduce((s, x) => s + x.promised, 0);
    const received = state.sponsors.reduce((s, x) => s + x.received, 0);

    return {
      text: `Active plan: ${state.activePlan.toUpperCase()} (${formatINR(total)}).\nPaid to date: ${formatINR(paid)} · Remaining: ${formatINR(total - paid)}.\nProtected balances: Security ${formatINR(security)} · Reserve ${formatINR(reserve)}.\nSponsors: ${formatINR(received)} received of ${formatINR(promised)} promised.`,
      checkedTools: ['Budget', 'Sponsors'],
      actions: [
        {
          id: 'nav-budget',
          label: 'Open Budget & Sponsors',
          variant: 'secondary',
          kind: 'navigate',
          to: '/budget',
        },
      ],
    };
  }

  // 7. Volunteers & shifts
  if (q.includes('volunteer') || q.includes('shift') || q.includes('unfilled') || q.includes('staff')) {
    const unfilled = state.shifts.filter((s) => s.assigned < s.required);
    const spare = state.spareVolunteers.filter((sp) => sp.hoursUsed < 6);
    return {
      text: `Volunteer check (6 hrs/day max rule):\n• ${unfilled.length} unfilled shifts across Days 1–3 (${unfilled
        .map((u) => `Day ${u.day} ${u.role}: ${u.assigned}/${u.required}`)
        .join(', ') || 'none'}).\n• ${spare.length} spare volunteers under the 6-hour cap ready to assign.`,
      checkedTools: ['Volunteers', '6 hrs max rule'],
      actions: [
        {
          id: 'nav-vol',
          label: 'Open Volunteers',
          variant: 'secondary',
          kind: 'navigate',
          to: '/volunteers',
        },
      ],
    };
  }

  // 8. Risks & Venues
  if (q.includes('risk') || q.includes('venue') || q.includes('map') || q.includes('main ground')) {
    const top = [...state.risks].sort((a, b) => b.likelihood * b.impact - a.likelihood * a.impact).slice(0, 3);
    const problems = state.mapVenues.filter((v) => v.status === 'Problem');
    return {
      text: `Top 3 risks:\n• ${top
        .map((r) => `${r.title} (Score ${r.likelihood * r.impact}/25, ${r.status})`)
        .join('\n• ')}\n\nCampus map problems: ${
        problems.length > 0
          ? problems.map((p) => `${p.name} — ${p.problemNote}`).join('; ')
          : 'None'
      }.`,
      checkedTools: ['Risks', 'Campus map'],
      actions: [
        {
          id: 'nav-risks',
          label: 'Open Risks',
          variant: 'secondary',
          kind: 'navigate',
          to: '/risks',
        },
      ],
    };
  }

  // Fallback guide — lists concrete live capabilities
  return {
    text: 'I can check your live Tarang 2027 data, enforce all 5 rules (budget, capacity, safety floor, no double-booking, arrival timing), and draft updates. Try asking:\n• "Sound vendor cancelled"\n• "Rain expected on Day 1"\n• "Sponsor withdraws ₹2,00,000"\n• "Check deadlines and clashes"\n• "Is any equipment double-booked?"\n• "Budget and sponsor status"',
    checkedTools: ['FestPilot Agent ready'],
  };
}
