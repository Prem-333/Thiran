import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Lock,
  MapPin,
  Pencil,
  RotateCcw,
  ShieldCheck,
  Store,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { validateOption } from '../agent/rules';
import {
  CASE_PRESETS,
  buildAgentAnalysis,
  matchCaseFromText,
  type AgentCaseId,
} from '../agent/scenarios';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useFest } from '../state/FestContext';
import type { ScheduleDay } from '../types/fest';
import { APP_TODAY_LABEL, formatINR } from '../utils/format';

const LOOP_STEPS = [
  { num: 1, title: 'Watch', desc: 'Spot change or alert' },
  { num: 2, title: 'Check', desc: 'Map affected data' },
  { num: 3, title: 'Re-plan', desc: 'Validate against rules' },
  { num: 4, title: 'Ask', desc: 'Accept, edit or reject' },
  { num: 5, title: 'Update', desc: 'Sync views & draft' },
];

export function AgentLoopPage() {
  const {
    state,
    applyAgentCase,
    undoHistoryEntry,
    addEquipmentBooking,
    deleteEquipmentBooking,
    resolveIncident,
    showToast,
    setChatOpen,
    sendChatMessage,
  } = useFest();

  const [selectedCaseId, setSelectedCaseId] = useState<AgentCaseId>('vendor-cancels');
  const [selectedOptionByCase, setSelectedOptionByCase] = useState<
    Partial<Record<AgentCaseId, string>>
  >({});
  const [isEditingPlan, setIsEditingPlan] = useState(false);
  const [editedQuote, setEditedQuote] = useState(178000);
  const [editedCoverCost, setEditedCoverCost] = useState(25000);

  const [reportText, setReportText] = useState('');
  const [bottomTab, setBottomTab] = useState<'history' | 'equipment'>('history');
  const [draftMessages, setDraftMessages] = useState<Partial<Record<AgentCaseId, string>>>({});
  const [eqOpen, setEqOpen] = useState(false);
  const [newEq, setNewEq] = useState({
    equipmentName: '4K Projector #1',
    venue: 'Amphitheatre',
    day: 1 as ScheduleDay,
    startHour: 15,
    endHour: 17,
    owner: 'Rohan Kulkarni',
  });

  const analysis = buildAgentAnalysis(selectedCaseId, state);
  const passingOptions = analysis.evaluatedOptions.filter((e) => e.passes);
  const activeOptionId =
    selectedOptionByCase[selectedCaseId] ||
    passingOptions[0]?.option.id ||
    analysis.evaluatedOptions[0]?.option.id;
  const activeEval =
    analysis.evaluatedOptions.find((e) => e.option.id === activeOptionId) ||
    analysis.evaluatedOptions[0];

  const currentDraft = draftMessages[selectedCaseId] ?? analysis.messageDraft;

  // Live budget metrics for purposeful Reserve / Protection visuals
  const stageAmt =
    state.budgetItems.find((b) => b.id === 'stage')?.amounts[state.activePlan] ?? 160000;
  const reserveAmt =
    state.budgetItems.find((b) => b.id === 'reserve')?.amounts[state.activePlan] ?? 0;
  const securityAmt =
    state.budgetItems.find((b) => b.id === 'security')?.amounts[state.activePlan] ?? 80000;

  // Live validation of edited values when Edit mode is active
  const editValidation =
    selectedCaseId === 'vendor-cancels'
      ? validateOption(
          {
            ...activeEval.option,
            vendorQuote: editedQuote,
            extraCostFromReserve: Math.max(0, editedQuote - stageAmt),
          },
          state
        )
      : selectedCaseId === 'rain-forecast'
      ? validateOption(
          {
            ...activeEval.option,
            extraCostFromReserve: editedCoverCost,
          },
          state
        )
      : { passes: true, violations: [] };

  const canAccept =
    !analysis.alreadyApplied && activeEval.passes && (!isEditingPlan || editValidation.passes);

  const plannedReserveDraw =
    selectedCaseId === 'vendor-cancels'
      ? isEditingPlan
        ? Math.max(0, editedQuote - stageAmt)
        : activeEval.option.extraCostFromReserve ?? 0
      : selectedCaseId === 'rain-forecast'
      ? isEditingPlan
        ? editedCoverCost
        : activeEval.option.extraCostFromReserve ?? 0
      : 0;

  const reserveAfter = Math.max(0, reserveAmt - plannedReserveDraw);
  const reserveDrawPct =
    reserveAmt > 0 ? Math.min(100, Math.round((plannedReserveDraw / reserveAmt) * 100)) : 0;

  // Live Deadline & Incident Alerts (Watch)
  const overdueVendors = state.vendors.filter((v) => v.status === 'Overdue');
  const overdueTasks = state.tasks.filter((t) => t.status === 'Overdue');
  const overdueApprovals = state.approvals.filter((a) => a.status === 'Overdue');
  const withdrawnSponsors = state.sponsors.filter((s) => s.status === 'Withdrawn');
  const openIncidents = state.incidents.filter((i) => i.status === 'Open');

  const watchAlerts = [
    ...withdrawnSponsors.map((s) => ({
      id: `sw-${s.id}`,
      kind: 'Sponsor withdrew',
      text: `${s.name} (${formatINR(s.promised)} shortfall)`,
      targetCase: 'sponsor-withdraws' as AgentCaseId,
    })),
    ...overdueVendors.map((v) => ({
      id: `dv-${v.id}`,
      kind: 'Vendor overdue',
      text: `${v.name} (deadline ${v.deadline})`,
      targetCase: 'vendor-cancels' as AgentCaseId,
    })),
    ...overdueTasks.map((t) => ({
      id: `dt-${t.id}`,
      kind: 'Task overdue',
      text: `${t.title} (${t.owner})`,
      targetCase: 'vendor-cancels' as AgentCaseId,
    })),
    ...overdueApprovals.map((a) => ({
      id: `da-${a.id}`,
      kind: 'Approval overdue',
      text: `${a.title} (${a.amountOrType})`,
      targetCase: 'sponsor-withdraws' as AgentCaseId,
    })),
  ];

  // Live Shared Equipment Double-Booking Check
  const isEquipmentDoubleBooked = (id: string) => {
    const target = state.equipmentBookings.find((e) => e.id === id);
    if (!target) return false;
    return state.equipmentBookings.some(
      (other) =>
        other.id !== target.id &&
        other.equipmentName === target.equipmentName &&
        other.day === target.day &&
        target.startHour < other.endHour &&
        target.endHour > other.startHour
    );
  };

  const eqConflicts = state.equipmentBookings.filter((e) => isEquipmentDoubleBooked(e.id)).length;
  const totalAlerts = watchAlerts.length + openIncidents.length;

  const handleSelectCase = (id: AgentCaseId) => {
    setSelectedCaseId(id);
    setIsEditingPlan(false);
    setEditedCoverCost(25000);
    setEditedQuote(178000);
  };

  const handleReportSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!reportText.trim()) return;
    const matched = matchCaseFromText(reportText);
    if (matched) {
      handleSelectCase(matched);
      showToast(
        `Matched change to "${CASE_PRESETS.find((c) => c.id === matched)?.label}".`,
        'green'
      );
    } else {
      sendChatMessage(reportText);
      setChatOpen(true);
    }
    setReportText('');
  };

  const handleCopyDraft = async () => {
    try {
      await navigator.clipboard.writeText(currentDraft);
      showToast('Message draft copied.', 'green');
    } catch {
      showToast('Draft ready to copy.', 'neutral');
    }
  };

  const handleAccept = () => {
    if (!canAccept) return;
    if (selectedCaseId === 'vendor-cancels') {
      const chosenVendor = activeEval.option.vendorName || 'SoundWave Events';
      const chosenQuote = isEditingPlan ? editedQuote : activeEval.option.vendorQuote ?? 178000;
      applyAgentCase(selectedCaseId, analysis.watchTrigger, {
        vendorName: chosenVendor,
        vendorQuote: chosenQuote,
      });
    } else if (selectedCaseId === 'rain-forecast') {
      const cost = isEditingPlan ? editedCoverCost : 25000;
      applyAgentCase(selectedCaseId, analysis.watchTrigger, { coverCost: cost });
    } else {
      applyAgentCase(selectedCaseId, analysis.watchTrigger);
    }
    setIsEditingPlan(false);
  };

  const activeLoopStep = analysis.alreadyApplied ? 5 : 4;

  return (
    <AppShell
      title="Re-plan & Watch"
      headerRight={
        <div className="flex items-center gap-2.5">
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <StatusBadge
            label={`${totalAlerts} alert${totalAlerts === 1 ? '' : 's'}`}
            tone={totalAlerts > 0 ? 'red' : 'green'}
          />
          {eqConflicts > 0 && <StatusBadge label="Equipment clash" tone="red" />}
        </div>
      }
    >
      <div className="space-y-4">
        {/* 5-Step Agent Loop Bar */}
        <section
          aria-label="Agent loop workflow"
          className="grid grid-cols-2 gap-2 rounded-[6px] border border-[#E5E7EB] bg-white p-3 sm:grid-cols-5"
        >
          {LOOP_STEPS.map((step) => {
            const done = step.num < activeLoopStep || analysis.alreadyApplied;
            const current = !analysis.alreadyApplied && step.num === activeLoopStep;
            return (
              <div
                key={step.num}
                className={`flex items-center gap-2.5 rounded-[6px] border px-3 py-2 ${
                  current
                    ? 'border-[#1F4FD8] bg-[#EEF2FF]/70'
                    : done
                    ? 'border-[#BBF7D0] bg-[#F0FDF4]/50'
                    : 'border-[#E5E7EB] bg-[#F7F8FA]'
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums ${
                    done
                      ? 'bg-[#166534] text-white'
                      : current
                      ? 'bg-[#1F4FD8] text-white'
                      : 'border border-[#D1D5DB] bg-white text-[#4B5563]'
                  }`}
                >
                  {done ? <Check className="h-3.5 w-3.5" strokeWidth={2.5} /> : step.num}
                </span>
                <div className="min-w-0">
                  <div className="truncate text-[12px] font-semibold text-[#111827]">
                    {step.title}
                  </div>
                  <div className="truncate text-[11px] text-[#6B7280]">{step.desc}</div>
                </div>
              </div>
            );
          })}
        </section>

        {/* Watch Alert Center (Deadlines + Mobile Incidents) */}
        {totalAlerts > 0 ? (
          <section className="overflow-hidden rounded-[6px] border border-[#FECACA] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#B91C1C]">
                <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span>Watch detected {totalAlerts} urgent items</span>
              </div>
              <span className="text-[12px] text-[#7F1D1D]">
                Click Check & re-plan on any alert to evaluate options
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 p-3 md:grid-cols-2">
              {openIncidents.map((inc) => (
                <div
                  key={inc.id}
                  className="flex items-center justify-between gap-3 rounded-[6px] border border-[#E5E7EB] border-l-4 border-l-[#DC2626] bg-[#FEF2F2]/35 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <StatusBadge label="Mobile incident" tone="red" />
                      <span className="text-[11px] text-[#6B7280] tabular-nums">
                        {inc.reportedAt} · {inc.venue}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[13px] font-medium text-[#111827]">
                      {inc.category}: {inc.note}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => resolveIncident(inc.id)}
                    className="h-8 shrink-0 rounded-[6px] border border-[#D1D5DB] bg-white px-2.5 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                  >
                    Resolve
                  </button>
                </div>
              ))}

              {watchAlerts.map((a) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between gap-3 rounded-[6px] border border-[#E5E7EB] border-l-4 border-l-[#DC2626] bg-[#FEF2F2]/25 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-[#B91C1C]">
                      {a.kind}
                    </span>
                    <p className="mt-0.5 truncate text-[13px] font-medium text-[#111827]">
                      {a.text}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectCase(a.targetCase)}
                    className="h-8 shrink-0 rounded-[6px] border border-[#FECACA] bg-white px-2.5 text-[12px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
                  >
                    Check & re-plan
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : (
          <div className="flex items-center gap-2 rounded-[6px] border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-[13px] font-medium text-[#166534]">
            <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Watch: All vendor deadlines, tasks, approvals, and mobile incidents are clear.</span>
          </div>
        )}

        {/* Step 1: Watch — Report or Pick Disruption */}
        <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-[#111827]">
                1. Watch — Report a change
              </h2>
              <p className="mt-0.5 text-[12px] text-[#6B7280]">
                Type a disruption or select a scenario below to check all impacted modules against
                hard rules.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="h-8 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Open AI Chat
            </button>
          </div>

          <form onSubmit={handleReportSubmit} className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              placeholder='Report change (e.g. "rain expected", "vendor cancelled", "sponsor withdrew") or ask any question...'
              value={reportText}
              onChange={(e) => setReportText(e.target.value)}
              className="h-9 min-w-[240px] flex-1 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#1F4FD8] focus:outline-none"
            />
            <button
              type="submit"
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Run Watch
            </button>
          </form>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            {CASE_PRESETS.map((c) => {
              const active = c.id === selectedCaseId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectCase(c.id)}
                  className={`rounded-[6px] border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-2 border-[#1F4FD8] bg-[#EEF2FF]/70'
                      : 'border-[#D1D5DB] bg-white hover:bg-[#F7F8FA]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-[13px] font-semibold ${
                        active ? 'text-[#1F4FD8]' : 'text-[#111827]'
                      }`}
                    >
                      {c.label}
                    </span>
                    {active && <StatusBadge label="Active" tone="neutral" />}
                  </div>
                  <div className="mt-1 text-[12px] text-[#6B7280]">{c.shortTrigger}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 2 & 3: Check & Re-plan */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Step 2: Check (Live State + Reserve Balance Meter) */}
          <section className="flex flex-col justify-between rounded-[6px] border border-[#E5E7EB] bg-white p-4 xl:col-span-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-[#111827]">
                  2. Check — Everything affected
                </h2>
                {analysis.alreadyApplied && <StatusBadge label="Applied" tone="green" />}
              </div>

              <dl className="mt-3 divide-y divide-[#E5E7EB] text-[13px]">
                {(
                  [
                    { label: 'Money', text: analysis.affected.money, icon: Wallet },
                    { label: 'Venues', text: analysis.affected.venues, icon: MapPin },
                    { label: 'Vendors', text: analysis.affected.vendors, icon: Store },
                    { label: 'Volunteers', text: analysis.affected.volunteers, icon: Users },
                    { label: 'Timings', text: analysis.affected.timings, icon: Clock },
                  ] as const
                ).map(({ label, text, icon: Icon }) => (
                  <div key={label} className="flex items-start gap-2.5 py-2.5">
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#6B7280]" strokeWidth={1.75} />
                    <div className="min-w-0">
                      <dt className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                        {label}
                      </dt>
                      <dd className="mt-0.5 text-[#111827] tabular-nums">{text}</dd>
                    </div>
                  </div>
                ))}
              </dl>
            </div>

            {/* Purposeful Visual: Reserve & Safety Balance Meter */}
            <div className="mt-4 rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-3">
              <div className="flex items-center justify-between text-[12px]">
                <span className="font-semibold text-[#111827]">Reserve impact</span>
                <span className="text-[#4B5563] tabular-nums">
                  {formatINR(reserveAfter)} left of {formatINR(reserveAmt)}
                </span>
              </div>
              <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-[4px] bg-[#E5E7EB]">
                {plannedReserveDraw > 0 && (
                  <div
                    className="h-full bg-[#D97706]"
                    style={{ width: `${reserveDrawPct}%` }}
                    title={`Allocated: ${formatINR(plannedReserveDraw)}`}
                  />
                )}
                <div
                  className="h-full bg-[#16A34A]"
                  style={{ width: `${Math.max(0, 100 - reserveDrawPct)}%` }}
                  title={`Remaining Reserve: ${formatINR(reserveAfter)}`}
                />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4B5563] tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-[2px] bg-[#D97706]" />
                  Draw: {formatINR(plannedReserveDraw)}
                </span>
                <span className="inline-flex items-center gap-1 font-medium text-[#166534]">
                  <Lock className="h-3 w-3" strokeWidth={2} />
                  Safety floor locked: {formatINR(securityAmt)}
                </span>
              </div>
            </div>
          </section>

          {/* Step 3: Re-plan with Hard Rules, Retry Log & Case Visual */}
          <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4 xl:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[#111827]">
                3. Re-plan — Rule-checked options & trade-offs
              </h2>
              <span className="inline-flex items-center gap-1 text-[12px] text-[#4B5563]">
                <ShieldCheck className="h-4 w-4 text-[#166534]" strokeWidth={1.75} />
                <span>5 hard rules active</span>
              </span>
            </div>

            {/* Purposeful Case Visual: only where it clarifies the physical/time constraint */}
            {selectedCaseId === 'vendor-cancels' && (
              <div className="mt-3 rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#111827]">
                    Arrival vs 9:00 AM setup deadline
                  </span>
                  <span className="text-[#6B7280] tabular-nums">8:00 AM – 11:00 AM</span>
                </div>
                <div className="relative mt-2.5 h-16 rounded-[4px] border border-[#E5E7EB] bg-white px-3 py-2">
                  {/* 9:00 AM vertical setup cutoff (33% of 8:00-11:00) */}
                  <div
                    className="absolute bottom-0 top-0 border-l-2 border-dashed border-[#DC2626]"
                    style={{ left: '33.3%' }}
                  >
                    <span className="ml-1 bg-white px-1 text-[10px] font-semibold text-[#B91C1C]">
                      9:00 AM Setup starts
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-3 gap-2 text-[11px] tabular-nums">
                    <div className="rounded-[4px] border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-[#166534]">
                      8:15 AM · AudioCraft
                    </div>
                    <div className="rounded-[4px] border border-[#BBF7D0] bg-[#F0FDF4] px-2 py-0.5 text-[#166534]">
                      8:30 AM · SoundWave
                    </div>
                    <div className="rounded-[4px] border border-[#FECACA] bg-[#FEF2F2] px-2 py-0.5 text-[#B91C1C]">
                      10:30 AM · Metro (Late)
                    </div>
                  </div>
                </div>
              </div>
            )}

            {selectedCaseId === 'rain-forecast' && (
              <div className="mt-3 rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#111827]">
                    Venue capacity vs 2,000 concert crowd
                  </span>
                  <span className="text-[#6B7280] tabular-nums">Rule: never exceed capacity</span>
                </div>
                <div className="mt-2.5 space-y-2 text-[12px] tabular-nums">
                  <div>
                    <div className="flex justify-between">
                      <span className="font-medium text-[#111827]">Main Ground (Outdoor)</span>
                      <span className="font-medium text-[#166534]">2,000 / 2,000 cap (Fits)</span>
                    </div>
                    <div className="mt-1 h-2 w-full rounded-[3px] bg-[#E5E7EB]">
                      <div className="h-full w-full rounded-[3px] bg-[#16A34A]" />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <span className="font-medium text-[#111827]">Auditorium (Indoor)</span>
                      <span className="font-medium text-[#B91C1C]">
                        2,000 / 600 cap (+1,400 overflow)
                      </span>
                    </div>
                    <div className="mt-1 flex h-2 w-full overflow-hidden rounded-[3px] bg-[#E5E7EB]">
                      <div className="h-full w-[30%] bg-[#DC2626]" />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {selectedCaseId === 'sponsor-withdraws' && (
              <div className="mt-3 rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#111827]">
                    Budget rebalance (₹8,00,000 to ₹6,00,000)
                  </span>
                  <span className="font-medium text-[#166534] tabular-nums">
                    Security & Reserve 100% locked
                  </span>
                </div>
                <div className="mt-2.5 grid grid-cols-7 gap-1.5 text-center text-[11px] tabular-nums">
                  {[
                    { name: 'Artists', pct: 67, amt: '1.6L', locked: false },
                    { name: 'Stage', pct: 75, amt: '1.2L', locked: false },
                    { name: 'Food', pct: 70, amt: '0.7L', locked: false },
                    { name: 'Safety', pct: 100, amt: '0.8L', locked: true },
                    { name: 'Mktg', pct: 50, amt: '0.3L', locked: false },
                    { name: 'Logis.', pct: 75, amt: '0.6L', locked: false },
                    { name: 'Resv.', pct: 100, amt: '0.8L', locked: true },
                  ].map((col) => (
                    <div key={col.name} className="rounded-[4px] border border-[#E5E7EB] bg-white p-1.5">
                      <div className="mx-auto flex h-10 w-3 items-end rounded-[2px] bg-[#E5E7EB]">
                        <div
                          className={`w-full rounded-[2px] ${
                            col.locked ? 'bg-[#16A34A]' : 'bg-[#1F4FD8]'
                          }`}
                          style={{ height: `${col.pct}%` }}
                        />
                      </div>
                      <div className="mt-1 font-medium text-[#111827]">{col.amt}</div>
                      <div className="text-[10px] text-[#6B7280]">{col.name}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Rule check & retry log */}
            <div className="mt-3 rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-3">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                Rule check & retry log
              </div>
              <ol className="mt-1.5 space-y-1 text-[12px] text-[#374151] tabular-nums">
                {analysis.retryTrace.map((line, i) => (
                  <li key={i}>
                    {i + 1}. {line}
                  </li>
                ))}
              </ol>
            </div>

            {analysis.humanEscalationNote && (
              <div className="mt-3 rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] p-3 text-[12px] font-medium text-[#92400E]">
                Human decision required: {analysis.humanEscalationNote}
              </div>
            )}

            <div className="mt-3 space-y-2.5">
              {analysis.evaluatedOptions.map(({ option, passes, violations }) => {
                const isSelected = passes && activeEval.option.id === option.id;
                return (
                  <div
                    key={option.id}
                    onClick={() => {
                      if (!passes) return;
                      setSelectedOptionByCase((prev) => ({
                        ...prev,
                        [selectedCaseId]: option.id,
                      }));
                      if (option.vendorQuote) setEditedQuote(option.vendorQuote);
                    }}
                    className={`rounded-[6px] border p-3.5 transition-colors ${
                      passes ? 'cursor-pointer' : 'cursor-not-allowed'
                    } ${
                      isSelected
                        ? 'border-2 border-[#1F4FD8] bg-[#EEF2FF]/60'
                        : passes
                        ? 'border-[#BBF7D0] bg-[#F0FDF4]/40 hover:border-[#1F4FD8]'
                        : 'border-[#FECACA] bg-[#FEF2F2]/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[14px] font-semibold text-[#111827]">
                        {option.title}
                      </span>
                      <div className="flex items-center gap-2">
                        {isSelected && <StatusBadge label="Selected" tone="neutral" />}
                        <StatusBadge
                          label={passes ? 'Passes all rules' : 'Blocked by rules'}
                          tone={passes ? 'green' : 'red'}
                        />
                      </div>
                    </div>
                    <p className="mt-1 text-[13px] text-[#374151] tabular-nums">{option.summary}</p>
                    <p className="mt-1 text-[12px] text-[#6B7280]">
                      <strong className="font-medium text-[#374151]">Trade-off:</strong>{' '}
                      {option.tradeOff}
                    </p>

                    {!passes && violations.length > 0 && (
                      <ul className="mt-2 space-y-1 border-t border-[#FECACA] pt-2 text-[12px] text-[#B91C1C]">
                        {violations.map((v) => (
                          <li key={v.rule}>
                            <strong>Rule broken ({v.rule}):</strong> {v.detail}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Step 4 & 5: Ask (Accept / Edit / Reject) & Update */}
        <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-[#111827]">
                4. Ask & 5. Update — Accept, edit, or reject
              </h2>
              <p className="mt-0.5 text-[12px] text-[#6B7280]">
                Selected: <strong className="text-[#111827]">{activeEval.option.title}</strong> ·
                Message recipient: {analysis.messageRecipient}
              </p>
            </div>
            {(selectedCaseId === 'vendor-cancels' || selectedCaseId === 'rain-forecast') &&
              !analysis.alreadyApplied && (
                <button
                  type="button"
                  onClick={() => setIsEditingPlan((v) => !v)}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>{isEditingPlan ? 'Done editing' : 'Edit plan amount'}</span>
                </button>
              )}
          </div>

          {isEditingPlan && (
            <div className="mt-3 rounded-[6px] border border-[#D1D5DB] bg-[#F7F8FA] p-3">
              {selectedCaseId === 'vendor-cancels' && (
                <div className="flex flex-wrap items-end gap-4">
                  <div>
                    <label
                      htmlFor="edit-vendor-quote"
                      className="block text-[12px] font-medium text-[#111827]"
                    >
                      Negotiated quote for {activeEval.option.vendorName} (₹)
                    </label>
                    <input
                      id="edit-vendor-quote"
                      type="number"
                      step={1000}
                      min={100000}
                      value={editedQuote}
                      onChange={(e) => setEditedQuote(Number(e.target.value) || 0)}
                      className="mt-1 h-9 w-48 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] tabular-nums"
                    />
                  </div>
                  <div className="text-[12px] text-[#4B5563] tabular-nums">
                    Extra from Reserve: {formatINR(Math.max(0, editedQuote - stageAmt))}
                  </div>
                </div>
              )}

              {selectedCaseId === 'rain-forecast' && (
                <div>
                  <label
                    htmlFor="edit-cover-cost"
                    className="block text-[12px] font-medium text-[#111827]"
                  >
                    Waterproof stage cover quote (₹ from Reserve)
                  </label>
                  <input
                    id="edit-cover-cost"
                    type="number"
                    step={1000}
                    min={0}
                    value={editedCoverCost}
                    onChange={(e) => setEditedCoverCost(Number(e.target.value) || 0)}
                    className="mt-1 h-9 w-48 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] tabular-nums"
                  />
                </div>
              )}

              {!editValidation.passes && (
                <div className="mt-2 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-[12px] font-medium text-[#B91C1C]">
                  {editValidation.violations.map((v) => (
                    <div key={v.rule}>
                      Rule check failed ({v.rule}): {v.detail}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <textarea
            rows={3}
            aria-label="Message draft for affected people"
            value={currentDraft}
            onChange={(e) =>
              setDraftMessages({ ...draftMessages, [selectedCaseId]: e.target.value })
            }
            className="mt-3 w-full rounded-[6px] border border-[#D1D5DB] bg-white p-3 text-[13px] leading-5 text-[#111827] focus:border-[#1F4FD8] focus:outline-none"
          />

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-[12px] text-[#6B7280]">
              {analysis.alreadyApplied
                ? 'This plan is already applied. Use Undo in Change history below to revert.'
                : 'Accepting updates Budget, Vendors, Campus map, Risks, and logs an Undo snapshot.'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyDraft}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#D1D5DB] bg-white px-3.5 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>Copy message</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsEditingPlan(false);
                  showToast('Option rejected. No changes made.', 'amber');
                }}
                className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={!canAccept}
                onClick={handleAccept}
                className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:cursor-not-allowed disabled:opacity-45"
              >
                <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                <span>{analysis.alreadyApplied ? 'Already applied' : 'Accept & update all views'}</span>
              </button>
            </div>
          </div>
        </section>

        {/* Change History (with Undo) & Shared Equipment Tracker */}
        <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4">
            <div className="flex gap-6">
              <button
                type="button"
                onClick={() => setBottomTab('history')}
                className={`-mb-px border-b-2 py-3 text-[13px] font-semibold ${
                  bottomTab === 'history'
                    ? 'border-[#1F4FD8] text-[#1F4FD8]'
                    : 'border-transparent text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                Change history ({state.changeHistory.length})
              </button>
              <button
                type="button"
                onClick={() => setBottomTab('equipment')}
                className={`-mb-px border-b-2 py-3 text-[13px] font-semibold ${
                  bottomTab === 'equipment'
                    ? 'border-[#1F4FD8] text-[#1F4FD8]'
                    : 'border-transparent text-[#4B5563] hover:text-[#111827]'
                }`}
              >
                Shared equipment tracker ({state.equipmentBookings.length})
                {eqConflicts > 0 ? ` · ${eqConflicts} clash` : ''}
              </button>
            </div>

            {bottomTab === 'equipment' && (
              <button
                type="button"
                onClick={() => setEqOpen(true)}
                className="h-8 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
              >
                Book equipment
              </button>
            )}
          </div>

          {bottomTab === 'history' ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                    <th className="px-4 py-2.5">Time</th>
                    <th className="px-3 py-2.5">Who</th>
                    <th className="px-3 py-2.5">What changed</th>
                    <th className="px-3 py-2.5">Why</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {state.changeHistory.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-[#6B7280]">
                        No agent updates applied yet. Accept a re-plan option above to log it with
                        one-click Undo.
                      </td>
                    </tr>
                  ) : (
                    state.changeHistory.map((entry, idx) => (
                      <tr key={entry.id} className="hover:bg-[#F7F8FA]">
                        <td className="px-4 py-3 whitespace-nowrap text-[#6B7280] tabular-nums">
                          {entry.timestamp}
                        </td>
                        <td className="px-3 py-3 font-medium text-[#111827]">{entry.who}</td>
                        <td className="px-3 py-3 font-semibold text-[#111827]">{entry.what}</td>
                        <td className="px-3 py-3 text-[#4B5563]">{entry.why}</td>
                        <td className="px-4 py-3 text-right">
                          {idx === 0 ? (
                            <button
                              type="button"
                              onClick={() => undoHistoryEntry(entry.id)}
                              className="inline-flex items-center gap-1 text-[13px] font-medium text-[#1F4FD8] hover:underline"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              <span>Undo</span>
                            </button>
                          ) : (
                            <span className="text-[12px] text-[#9CA3AF]">Undo latest first</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div>
              {/* Compact Day 1 equipment timeline bar highlighting overlaps */}
              <div className="border-b border-[#E5E7EB] bg-[#F7F8FA] px-4 py-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="font-semibold text-[#111827]">
                    Equipment timeline (9 AM – 9 PM)
                  </span>
                  <span className="text-[#6B7280]">
                    Overlapping bars in red indicate double-booked gear
                  </span>
                </div>
                <div className="mt-2 space-y-1.5">
                  {state.equipmentBookings.map((eq) => {
                    const conflict = isEquipmentDoubleBooked(eq.id);
                    const leftPct = ((eq.startHour - 9) / 12) * 100;
                    const widthPct = ((eq.endHour - eq.startHour) / 12) * 100;
                    return (
                      <div key={eq.id} className="grid grid-cols-[170px_1fr] items-center gap-3">
                        <span className="truncate text-[11px] font-medium text-[#374151]">
                          {eq.equipmentName} ({eq.venue})
                        </span>
                        <div className="relative h-5 rounded-[4px] border border-[#E5E7EB] bg-white">
                          <div
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            className={`absolute bottom-0.5 top-0.5 flex items-center rounded-[3px] px-1.5 text-[10px] font-medium tabular-nums ${
                              conflict
                                ? 'border border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]'
                                : 'border border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]'
                            }`}
                          >
                            D{eq.day} {eq.startHour}:00–{eq.endHour}:00
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                      <th className="px-4 py-2.5">Equipment</th>
                      <th className="px-3 py-2.5">Venue</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Day & time</th>
                      <th className="px-3 py-2.5">Owner</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Remove</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {state.equipmentBookings.map((eq) => {
                      const conflict = isEquipmentDoubleBooked(eq.id);
                      return (
                        <tr key={eq.id} className="hover:bg-[#F7F8FA]">
                          <td className="px-4 py-3 font-semibold text-[#111827]">
                            {eq.equipmentName}
                          </td>
                          <td className="px-3 py-3 text-[#4B5563]">{eq.venue}</td>
                          <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                            Day {eq.day} · {eq.startHour}:00 – {eq.endHour}:00
                          </td>
                          <td className="px-3 py-3 text-[#4B5563]">{eq.owner}</td>
                          <td className="px-3 py-3">
                            <StatusBadge
                              label={conflict ? 'Double-booked' : 'Reserved'}
                              tone={conflict ? 'red' : 'green'}
                            />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              aria-label={`Remove ${eq.equipmentName}`}
                              onClick={() => deleteEquipmentBooking(eq.id)}
                              className="rounded p-1 text-[#6B7280] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Book Equipment Modal */}
      <Modal
        open={eqOpen}
        title="Book shared equipment"
        onClose={() => setEqOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEqOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-eq-form"
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Save booking
            </button>
          </>
        }
      >
        <form
          id="add-eq-form"
          onSubmit={(e) => {
            e.preventDefault();
            addEquipmentBooking(newEq);
            setEqOpen(false);
          }}
          className="space-y-3"
        >
          <div>
            <label htmlFor="eq-name" className="block text-[13px] font-medium text-[#111827]">
              Equipment
            </label>
            <select
              id="eq-name"
              value={newEq.equipmentName}
              onChange={(e) => setNewEq({ ...newEq, equipmentName: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
            >
              <option value="4K Projector #1">4K Projector #1</option>
              <option value="Wireless Mic Set A">Wireless Mic Set A</option>
              <option value="65 kVA DG Set">65 kVA DG Set</option>
              <option value="Line Array PA">Line Array PA</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="eq-venue" className="block text-[13px] font-medium text-[#111827]">
                Venue
              </label>
              <select
                id="eq-venue"
                value={newEq.venue}
                onChange={(e) => setNewEq({ ...newEq, venue: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                {state.mapVenues.map((v) => (
                  <option key={v.id} value={v.name}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="eq-day" className="block text-[13px] font-medium text-[#111827]">
                Day
              </label>
              <select
                id="eq-day"
                value={newEq.day}
                onChange={(e) => setNewEq({ ...newEq, day: Number(e.target.value) as ScheduleDay })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                <option value={1}>Day 1 (12 Mar)</option>
                <option value={2}>Day 2 (13 Mar)</option>
                <option value={3}>Day 3 (14 Mar)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="eq-start" className="block text-[13px] font-medium text-[#111827]">
                Start hour (9–20)
              </label>
              <input
                id="eq-start"
                type="number"
                min={9}
                max={20}
                value={newEq.startHour}
                onChange={(e) => setNewEq({ ...newEq, startHour: Number(e.target.value) })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="eq-end" className="block text-[13px] font-medium text-[#111827]">
                End hour (10–21)
              </label>
              <input
                id="eq-end"
                type="number"
                min={10}
                max={21}
                value={newEq.endHour}
                onChange={(e) => setNewEq({ ...newEq, endHour: Number(e.target.value) })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
