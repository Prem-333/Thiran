import type { FestState } from '../types/fest';
import { formatINR } from '../utils/format';
import { findBudgetItem, findVenueByRef } from './planner';
import { validateOption, type ProposedOption, type RuleViolation } from './rules';

export type AgentCaseId = 'sponsor-withdraws' | 'vendor-cancels' | 'rain-forecast';

export interface RuleCheckRow {
  label: string;
  pass: boolean;
  note?: string;
}

export interface BeforeAfterItem {
  label: string;
  before: string;
  after: string;
  delta: string;
  tone: 'green' | 'amber' | 'red' | 'neutral';
}

export interface EvaluatedOption {
  option: ProposedOption;
  passes: boolean;
  violations: RuleViolation[];
  costImpact: string;
  timeImpact: string;
  ruleMatrix: RuleCheckRow[];
  beforeAfter: BeforeAfterItem[];
}

export interface AgentCaseAnalysis {
  id: AgentCaseId;
  label: string;
  watchTrigger: string;
  alreadyApplied: boolean;
  affectedModules: Array<'Budget' | 'Schedule' | 'Vendors' | 'Volunteers' | 'Risks'>;
  affected: {
    money: string;
    venues: string;
    vendors: string;
    volunteers: string;
    timings: string;
  };
  retryTrace: string[];
  evaluatedOptions: EvaluatedOption[];
  humanEscalationNote?: string;
  messageRecipient: string;
  messageDraft: string;
}

export const CASE_PRESETS: Array<{ id: AgentCaseId; label: string; shortTrigger: string }> = [
  {
    id: 'sponsor-withdraws',
    label: 'Sponsor withdraws ₹2,00,000',
    shortTrigger: 'FinServe India withdrew ₹2,00,000 commitment.',
  },
  {
    id: 'vendor-cancels',
    label: 'Sound vendor cancels',
    shortTrigger: 'Decibel Pro Audio cancelled for 12–14 Mar.',
  },
  {
    id: 'rain-forecast',
    label: 'Rain forecast (Day 1)',
    shortTrigger: '65% rain forecast for Day 1 evening (6:00 PM – 9:00 PM).',
  },
];

export function matchCaseFromText(text: string): AgentCaseId | null {
  const q = text.toLowerCase();
  if (q.includes('rain') || q.includes('weather') || q.includes('storm') || q.includes('drizzle')) {
    return 'rain-forecast';
  }
  if (
    q.includes('vendor') ||
    q.includes('sound') ||
    q.includes('cancel') ||
    q.includes('audio') ||
    q.includes('dg') ||
    q.includes('voltgrid')
  ) {
    return 'vendor-cancels';
  }
  if (
    q.includes('sponsor') ||
    q.includes('withdraw') ||
    q.includes('budget') ||
    q.includes('money') ||
    q.includes('finserve')
  ) {
    return 'sponsor-withdraws';
  }
  return null;
}

function buildRuleMatrix(
  option: ProposedOption,
  violations: RuleViolation[],
  state: FestState
): RuleCheckRow[] {
  const reserveAmt =
    findBudgetItem(state.budgetItems, 'reserve')?.amounts[state.activePlan] ?? 0;

  const budgetFail = violations.find((v) => v.rule === 'Stay within the budget');
  const capFail = violations.find((v) => v.rule === 'Never exceed venue capacity');
  const safetyFail = violations.find((v) => v.rule === 'Never cut safety or medical spending');
  const bookingFail = violations.find(
    (v) =>
      v.rule === 'No double-booking of people or places' ||
      v.rule === 'Arrive before setup starts'
  );

  return [
    {
      label: 'Within budget',
      pass: !budgetFail,
      note: budgetFail
        ? budgetFail.detail
        : option.extraCostFromReserve !== undefined
        ? `Reserve ${formatINR(reserveAmt)} covers ${formatINR(option.extraCostFromReserve)}`
        : 'Fits cap',
    },
    {
      label: 'Within venue capacity',
      pass: !capFail,
      note: capFail ? capFail.detail : 'Within crowd limit',
    },
    {
      label: 'Safety & medical not cut',
      pass: !safetyFail,
      note: safetyFail ? safetyFail.detail : '₹80,000 floor intact',
    },
    {
      label: 'No double-booking',
      pass: !bookingFail,
      note: bookingFail
        ? bookingFail.detail
        : option.arrivalTimeLabel
        ? `Arrives ${option.arrivalTimeLabel} before 9:00 AM setup`
        : 'No venue or gear overlap',
    },
  ];
}

export function buildAgentAnalysis(caseId: AgentCaseId, state: FestState): AgentCaseAnalysis {
  const planTotal = state.budgetItems.reduce((sum, b) => sum + b.amounts[state.activePlan], 0);
  const reserveAmt =
    findBudgetItem(state.budgetItems, 'reserve')?.amounts[state.activePlan] ?? 0;
  const securityAmt =
    findBudgetItem(state.budgetItems, 'security')?.amounts[state.activePlan] ?? 0;
  const stageAmt =
    findBudgetItem(state.budgetItems, 'stage')?.amounts[state.activePlan] ?? 160000;
  const logisticsAmt =
    findBudgetItem(state.budgetItems, 'logistics')?.amounts[state.activePlan] ?? 80000;

  const soundVendor =
    state.vendors.find((v) => v.id === 'v1') ||
    state.vendors.find((v) => v.service.toLowerCase().includes('sound')) ||
    state.vendors[0];
  const mainGround = findVenueByRef(state.mapVenues, 'main-ground') || findVenueByRef(state.mapVenues, 'Main Ground');
  const auditorium = findVenueByRef(state.mapVenues, 'auditorium') || findVenueByRef(state.mapVenues, 'Auditorium');
  const rainRisk =
    state.risks.find((r) => r.id === 'r5') ||
    state.risks.find((r) => r.title.toLowerCase().includes('drizzle') || r.title.toLowerCase().includes('rain'));
  const openingConcert =
    state.scheduleSlots.find((s) => s.id === 's3') ||
    state.scheduleSlots.find((s) => s.title.toLowerCase().includes('concert'));

  if (caseId === 'sponsor-withdraws') {
    const alreadyApplied = state.activePlan === 'save' && state.whatIfDecision === 'accepted';
    const rawOptions: Array<{
      option: ProposedOption;
      costImpact: string;
      timeImpact: string;
      beforeAfter: BeforeAfterItem[];
    }> = [
      {
        option: {
          id: 'opt-save-money',
          title: 'Switch to Save Money plan (₹6,00,000)',
          summary:
            'Trim Artists (-₹80k), Stage (-₹40k), Food (-₹30k), Marketing (-₹30k), Logistics (-₹20k). Security (₹80,000) and Reserve (₹80,000) stay untouched.',
          tradeOff:
            'Switches national headliner to regional band and drops side LED wings while protecting safety and reserve.',
          newTotalBudget: 600000,
          budgetCap: 600000,
          cutsSafetyOrMedical: false,
        },
        costImpact: '-₹2,00,000 total',
        timeImpact: 'No schedule shift',
        beforeAfter: [
          { label: 'Total budget', before: formatINR(planTotal), after: '₹6,00,000', delta: '-₹2,00,000', tone: 'amber' },
          { label: 'Artists', before: '₹2,40,000', after: '₹1,60,000', delta: '-₹80,000', tone: 'amber' },
          { label: 'Stage, sound & light', before: formatINR(stageAmt), after: '₹1,20,000', delta: '-₹40,000', tone: 'amber' },
          { label: 'Security & medical', before: formatINR(securityAmt), after: '₹80,000', delta: 'Unchanged', tone: 'green' },
          { label: 'Reserve', before: formatINR(reserveAmt), after: '₹80,000', delta: 'Unchanged', tone: 'green' },
        ],
      },
      {
        option: {
          id: 'opt-cut-safety',
          title: 'Cut Security & Reserve to keep headliner',
          summary: `Reduce Security and medical by ₹40,000 (below ${formatINR(securityAmt)}) and Reserve by ₹40,000.`,
          tradeOff: 'Preserves full artist budget but leaves 2,500 students under-protected.',
          cutsSafetyOrMedical: true,
        },
        costImpact: '-₹80,000 safety/reserve',
        timeImpact: 'No schedule shift',
        beforeAfter: [
          { label: 'Security & medical', before: formatINR(securityAmt), after: '₹40,000', delta: '-₹40,000 (Blocked)', tone: 'red' },
          { label: 'Reserve', before: formatINR(reserveAmt), after: '₹40,000', delta: '-₹40,000', tone: 'red' },
          { label: 'Artists', before: '₹2,40,000', after: '₹2,40,000', delta: 'Unchanged', tone: 'neutral' },
        ],
      },
    ];

    const evaluatedOptions: EvaluatedOption[] = rawOptions.map((item) => {
      const res = validateOption(item.option, state);
      return {
        ...item,
        ...res,
        ruleMatrix: buildRuleMatrix(item.option, res.violations, state),
      };
    });

    return {
      id: caseId,
      label: 'Sponsor withdraws ₹2,00,000',
      watchTrigger: 'FinServe India withdrew ₹2,00,000 sponsorship (Risk #1 triggered).',
      alreadyApplied,
      affectedModules: ['Budget', 'Vendors', 'Risks'],
      affected: {
        money: `Current plan total is ${formatINR(planTotal)}. Reserve holds ${formatINR(reserveAmt)}; Security holds ${formatINR(securityAmt)}.`,
        venues: `All ${state.mapVenues.length} venues remain active; no capacity changes.`,
        vendors: `Aarohan Artist Desk (${formatINR(240000)} → ${formatINR(160000)}) and ${soundVendor?.name || 'Stage vendor'} (${formatINR(stageAmt)} → ${formatINR(120000)}).`,
        volunteers: 'All 48 volunteers and 6 hrs/day shifts remain unchanged.',
        timings: 'Day 1–3 schedule timings unchanged.',
      },
      retryTrace: [
        'Checked Attempt 1 (cut Security & Reserve): BLOCKED — violates "Never cut safety or medical spending".',
        'Retried with Save Money rebalance (₹6,00,000): PASSED all 4 rules.',
      ],
      evaluatedOptions,
      messageRecipient: 'Ananya Nair, Kabir Sharma, Rohan Kulkarni',
      messageDraft:
        'Team — FinServe India withdrew ₹2,00,000. We are switching Tarang 2027 to the Save Money plan (₹6,00,000). Security (₹80,000) and Reserve (₹80,000) are untouched. Please pause non-essential print and confirm revised quotes with Aarohan Artist Desk and Decibel Pro Audio.',
    };
  }

  if (caseId === 'vendor-cancels') {
    const alreadyApplied =
      soundVendor?.name === 'SoundWave Events' || soundVendor?.name === 'AudioCraft Backup';
    const backupName = soundVendor?.backupVendor || 'SoundWave Events';
    const backupPhone = soundVendor?.backupPhone || '+91 98192 77012';
    const extraSoundWave = Math.max(0, 178000 - stageAmt);
    const extraAudioCraft = Math.max(0, 192000 - stageAmt);

    const rawOptions: Array<{
      option: ProposedOption;
      costImpact: string;
      timeImpact: string;
      beforeAfter: BeforeAfterItem[];
    }> = [
      {
        option: {
          id: 'opt-soundwave',
          title: `${backupName} (₹1,78,000 · Arrives 8:30 AM)`,
          summary: `Extra cost ${formatINR(extraSoundWave)} from Reserve (${formatINR(Math.max(0, reserveAmt - extraSoundWave))} Reserve left). Arrives 30 min before 9:00 AM setup.`,
          tradeOff: `Lowest-cost option that passes Reserve budget and arrives before 9:00 AM setup.`,
          vendorName: backupName,
          vendorQuote: 178000,
          arrivalTimeLabel: '8:30 AM',
          arrivalHour: 8.5,
          setupStartHour: 9,
          extraCostFromReserve: extraSoundWave,
        },
        costImpact: `+${formatINR(extraSoundWave)} from Reserve`,
        timeImpact: 'Arrives 8:30 AM (30m buffer)',
        beforeAfter: [
          { label: 'Sound vendor', before: soundVendor?.name || 'Decibel Pro Audio', after: backupName, delta: 'Replaced', tone: 'green' },
          { label: 'Stage, sound & light', before: formatINR(stageAmt), after: '₹1,78,000', delta: `+${formatINR(extraSoundWave)}`, tone: 'amber' },
          { label: 'Reserve', before: formatINR(reserveAmt), after: formatINR(Math.max(0, reserveAmt - extraSoundWave)), delta: `-${formatINR(extraSoundWave)}`, tone: 'amber' },
          { label: 'Total budget', before: formatINR(planTotal), after: formatINR(planTotal), delta: '₹0 (Balanced)', tone: 'green' },
        ],
      },
      {
        option: {
          id: 'opt-audiocraft',
          title: 'AudioCraft Backup (₹1,92,000 · Arrives 8:15 AM)',
          summary: `Extra cost ${formatINR(extraAudioCraft)} from Reserve (${formatINR(Math.max(0, reserveAmt - extraAudioCraft))} Reserve left). Arrives 45 min before 9:00 AM setup.`,
          tradeOff: `Costs ₹14,000 more than ${backupName}, but arrives 15 min earlier with a spare digital mixer.`,
          vendorName: 'AudioCraft Backup',
          vendorQuote: 192000,
          arrivalTimeLabel: '8:15 AM',
          arrivalHour: 8.25,
          setupStartHour: 9,
          extraCostFromReserve: extraAudioCraft,
        },
        costImpact: `+${formatINR(extraAudioCraft)} from Reserve`,
        timeImpact: 'Arrives 8:15 AM (45m buffer)',
        beforeAfter: [
          { label: 'Sound vendor', before: soundVendor?.name || 'Decibel Pro Audio', after: 'AudioCraft Backup', delta: 'Replaced', tone: 'green' },
          { label: 'Stage, sound & light', before: formatINR(stageAmt), after: '₹1,92,000', delta: `+${formatINR(extraAudioCraft)}`, tone: 'amber' },
          { label: 'Reserve', before: formatINR(reserveAmt), after: formatINR(Math.max(0, reserveAmt - extraAudioCraft)), delta: `-${formatINR(extraAudioCraft)}`, tone: 'amber' },
          { label: 'Total budget', before: formatINR(planTotal), after: formatINR(planTotal), delta: '₹0 (Balanced)', tone: 'green' },
        ],
      },
      {
        option: {
          id: 'opt-metro-late',
          title: 'Metro Acoustics (₹1,65,000 · Arrives 10:30 AM)',
          summary: `Costs only ${formatINR(Math.max(0, 165000 - stageAmt))} extra, but truck arrives 90 min after 9:00 AM setup starts.`,
          tradeOff: 'Saves money, but misses 9:00 AM Main Ground stage truss rig.',
          vendorName: 'Metro Acoustics',
          vendorQuote: 165000,
          arrivalTimeLabel: '10:30 AM',
          arrivalHour: 10.5,
          setupStartHour: 9,
          extraCostFromReserve: Math.max(0, 165000 - stageAmt),
        },
        costImpact: `+${formatINR(Math.max(0, 165000 - stageAmt))} from Reserve`,
        timeImpact: 'Arrives 10:30 AM (90m late)',
        beforeAfter: [
          { label: 'Setup start', before: '9:00 AM', after: '10:30 AM', delta: '+90m delay (Blocked)', tone: 'red' },
          { label: 'Stage, sound & light', before: formatINR(stageAmt), after: '₹1,65,000', delta: '+₹5,000', tone: 'amber' },
        ],
      },
      {
        option: {
          id: 'opt-stagecraft',
          title: 'StageCraft Pro (₹2,55,000 · Arrives 8:00 AM)',
          summary: `Requires ${formatINR(Math.max(0, 255000 - stageAmt))} extra from Reserve (currently ${formatINR(reserveAmt)}).`,
          tradeOff: 'Includes extra LED wings but exceeds our emergency Reserve.',
          vendorName: 'StageCraft Pro',
          vendorQuote: 255000,
          arrivalTimeLabel: '8:00 AM',
          arrivalHour: 8,
          setupStartHour: 9,
          extraCostFromReserve: Math.max(0, 255000 - stageAmt),
        },
        costImpact: `+${formatINR(Math.max(0, 255000 - stageAmt))} (Over Reserve)`,
        timeImpact: 'Arrives 8:00 AM (60m buffer)',
        beforeAfter: [
          { label: 'Reserve needed', before: formatINR(reserveAmt), after: 'Short by ₹15,000', delta: 'Over cap (Blocked)', tone: 'red' },
        ],
      },
    ];

    const evaluatedOptions: EvaluatedOption[] = rawOptions.map((item) => {
      const res = validateOption(item.option, state);
      return {
        ...item,
        ...res,
        ruleMatrix: buildRuleMatrix(item.option, res.violations, state),
      };
    });
    const allFailed = evaluatedOptions.every((e) => !e.passes);

    return {
      id: caseId,
      label: 'Sound vendor cancels',
      watchTrigger: `${soundVendor?.name || 'Decibel Pro Audio'} cancelled Stage, sound & light for 12–14 Mar.`,
      alreadyApplied,
      affectedModules: ['Budget', 'Schedule', 'Vendors', 'Volunteers'],
      affected: {
        money: `Stage, sound & light cap is ${formatINR(stageAmt)}; Reserve currently holds ${formatINR(reserveAmt)}.`,
        venues: `${mainGround?.name || 'Main Ground'} (${mainGround?.capacity.toLocaleString('en-IN') || '2,000'} cap) needs PA, line array & lighting rig.`,
        vendors: `Checked 4 replacement vendors against Reserve (${formatINR(reserveAmt)}) and 9:00 AM setup arrival.`,
        volunteers: 'Stage runner crew (4 volunteers, Rohan Kulkarni) waiting on 9:00 AM rig arrival.',
        timings: 'Main Ground setup runs 12 Mar, 9:00 AM – 2:00 PM (must arrive before 9:00 AM).',
      },
      retryTrace: [
        `Attempt 1 (StageCraft Pro at ₹2,55,000): BLOCKED — exceeds Reserve (${formatINR(reserveAmt)}).`,
        'Attempt 2 (Metro Acoustics at ₹1,65,000): BLOCKED — arrives 10:30 AM, after 9:00 AM setup starts.',
        evaluatedOptions[0].passes
          ? `Attempt 3 (${backupName} at ₹1,78,000, arrives 8:30 AM): PASSED all rules (${formatINR(Math.max(0, reserveAmt - extraSoundWave))} Reserve left).`
          : `Attempt 3 (${backupName}): BLOCKED — Reserve (${formatINR(reserveAmt)}) too low.`,
      ],
      evaluatedOptions,
      humanEscalationNote: allFailed
        ? `Available Reserve (${formatINR(reserveAmt)}) cannot cover any on-time replacement vendor. Ask a coordinator to increase budget or adjust setup timing.`
        : undefined,
      messageRecipient: `${backupName} (${backupPhone}) & Rohan Kulkarni`,
      messageDraft: `Hi ${backupName}, Decibel Pro Audio cancelled. Please confirm Tarang 2027 Main Ground PA, line array, and stage lighting for 12–14 Mar at ₹1,78,000 incl. GST. Setup gate opens 12 Mar at 8:30 AM (before 9:00 AM rig). Reply to lock PO.`,
    };
  }

  // Case 3: rain-forecast
  const alreadyApplied = rainRisk?.status === 'Mitigated';
  const rawOptions: Array<{
    option: ProposedOption;
    costImpact: string;
    timeImpact: string;
    beforeAfter: BeforeAfterItem[];
  }> = [
    {
      option: {
        id: 'opt-waterproof-covers',
        title: 'Keep Main Ground + waterproof stage covers (₹25,000)',
        summary: `Uses ₹25,000 from Reserve (${formatINR(Math.max(0, reserveAmt - 25000))} Reserve left; moves ₹25,000 to Logistics). Keeps 2,000 capacity and zero double-booking.`,
        tradeOff:
          'Protects sound & lighting gear and obeys venue capacity, though audience area remains open-air.',
        extraCostFromReserve: 25000,
      },
      costImpact: '+₹25,000 from Reserve',
      timeImpact: 'Deliver by 2:00 PM Day 1',
      beforeAfter: [
        { label: 'Logistics cap', before: formatINR(logisticsAmt), after: formatINR(logisticsAmt + 25000), delta: '+₹25,000', tone: 'amber' },
        { label: 'Reserve', before: formatINR(reserveAmt), after: formatINR(Math.max(0, reserveAmt - 25000)), delta: '-₹25,000', tone: 'amber' },
        { label: 'Rain risk (r5)', before: rainRisk?.status || 'Watch', after: 'Mitigated', delta: 'Covered', tone: 'green' },
        { label: 'Concert capacity', before: '2,000 cap', after: '2,000 cap', delta: 'Preserved', tone: 'green' },
      ],
    },
    {
      option: {
        id: 'opt-move-auditorium',
        title: 'Move Opening concert to Auditorium (6 PM – 9 PM)',
        summary: `Relocate ${openingConcert?.title || 'Opening concert'} (${mainGround?.capacity.toLocaleString('en-IN') || '2,000'} crowd) indoors to Auditorium.`,
        tradeOff: `Dry indoor hall, but Auditorium holds only ${auditorium?.capacity.toLocaleString('en-IN') || '600'} and overlaps Debate semi-final (5–7 PM).`,
        targetVenueId: 'auditorium',
        expectedCrowd: 2000,
        slotDay: 1,
        slotStartHour: 18,
        slotEndHour: 21,
      },
      costImpact: '₹0',
      timeImpact: 'Clashes 6–7 PM',
      beforeAfter: [
        { label: 'Venue capacity', before: '2,000 cap', after: '600 cap', delta: '-1,400 overflow (Blocked)', tone: 'red' },
        { label: 'Schedule overlap', before: 'Clear', after: 'Debate semi-final', delta: 'Double-booked (Blocked)', tone: 'red' },
      ],
    },
  ];

  const evaluatedOptions: EvaluatedOption[] = rawOptions.map((item) => {
    const res = validateOption(item.option, state);
    return {
      ...item,
      ...res,
      ruleMatrix: buildRuleMatrix(item.option, res.violations, state),
    };
  });

  return {
    id: caseId,
    label: 'Rain forecast (Day 1)',
    watchTrigger: '65% rain forecast for Day 1 evening (12 Mar, 6:00 PM – 9:00 PM) at Main Ground.',
    alreadyApplied,
    affectedModules: ['Budget', 'Schedule', 'Vendors', 'Risks'],
    affected: {
      money: `Waterproof truss & stage covers cost ₹25,000 from Reserve (${formatINR(reserveAmt)} available).`,
      venues: `Main Ground (${mainGround?.capacity.toLocaleString('en-IN') || '2,000'} cap, Outdoor) vs Auditorium (${auditorium?.capacity.toLocaleString('en-IN') || '600'} cap, Indoor).`,
      vendors: `${soundVendor?.name || 'Decibel Pro Audio'} & VoltGrid Rentals (DG rain shield).`,
      volunteers: 'Stage runners and Gate 3 exit guides on standby.',
      timings: 'Opening concert · Headliner (12 Mar, 6:00 PM – 9:00 PM).',
    },
    retryTrace: [
      `Attempt 1 (move to Auditorium): BLOCKED — violates "Never exceed venue capacity" (2,000 > ${auditorium?.capacity || 600}) & "No double-booking" (Debate semi-final 5–7 PM).`,
      evaluatedOptions[0].passes
        ? 'Attempt 2 (Main Ground waterproof covers, ₹25,000): PASSED capacity & budget rules; asking coordinator to confirm open-air trade-off.'
        : 'Attempt 2 (Main Ground waterproof covers): BLOCKED — insufficient Reserve.',
    ],
    evaluatedOptions,
    humanEscalationNote:
      'No indoor venue satisfies the 2,000-student capacity rule (Auditorium max is 600). Ask a coordinator to approve waterproof stage covers at Main Ground or split/reschedule.',
    messageRecipient: 'Rohan Kulkarni & Priya Menon',
    messageDraft:
      'Alert: 65% rain forecast for Day 1 (6–9 PM). Keeping Opening concert at Main Ground (2,000 cap) with waterproof stage truss covers (₹25,000 from Reserve). Rohan: confirm cover delivery by 2 PM. Priya: keep Gate 3 dry-exit lane ready.',
  };
}
