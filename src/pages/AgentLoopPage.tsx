import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Lock,
  MapPin,
  Pencil,
  Plus,
  RotateCcw,
  ShieldAlert,
  Store,
  Trash2,
  Users,
  Wallet,
} from 'lucide-react';
import { findBudgetItem } from '../agent/planner';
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
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type { ScheduleDay } from '../types/fest';
import { APP_TODAY_LABEL, formatINR } from '../utils/format';

type UserRole = 'Fest Head' | 'Coordinator' | 'Viewer';
type ViewState = 'live' | 'loading' | 'empty' | 'error';

const LOOP_STEPS = [
  { num: 1, title: 'Watch', desc: 'Spot change or alert' },
  { num: 2, title: 'Check', desc: 'Map affected data' },
  { num: 3, title: 'Re-plan', desc: 'Validate against rules' },
  { num: 4, title: 'Ask', desc: 'Accept, edit or reject' },
  { num: 5, title: 'Update', desc: 'Sync views & draft' },
];

const ALL_MODULES: Array<'Budget' | 'Schedule' | 'Vendors' | 'Volunteers' | 'Risks'> = [
  'Budget',
  'Schedule',
  'Vendors',
  'Volunteers',
  'Risks',
];

export function AgentLoopPage() {
  const { activeFestId } = useAuth();
  const {
    state,
    applyAgentCase,
    undoHistoryEntry,
    addEquipmentBooking,
    deleteEquipmentBooking,
    resolveIncident,
    refreshFestData,
    showToast,
    setChatOpen,
    sendChatMessage,
  } = useFest();

  useEffect(() => {
    if (!activeFestId) return;
    void refreshFestData().catch(() => {
      // Keep cached context state on transient network failure
    });
  }, [activeFestId, refreshFestData]);

  const [role, setRole] = useState<UserRole>('Fest Head');
  const [viewState, setViewState] = useState<ViewState>('live');
  const [lastUpdatedLabel, setLastUpdatedLabel] = useState('11:42 AM · 22 Dec 2026');

  const [selectedCaseId, setSelectedCaseId] = useState<AgentCaseId>('vendor-cancels');
  const [selectedOptionByCase, setSelectedOptionByCase] = useState<
    Partial<Record<AgentCaseId, string>>
  >({});
  const [showExtraOptions, setShowExtraOptions] = useState(false);
  const [showRetryLog, setShowRetryLog] = useState(false);

  const [isEditingPlan, setIsEditingPlan] = useState(false);
  const [editedQuote, setEditedQuote] = useState(178000);
  const [editedCoverCost, setEditedCoverCost] = useState(25000);

  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportText, setReportText] = useState('');
  const [reportSource, setReportSource] = useState<
    'Organiser report' | 'Vendor update' | 'Weather forecast'
  >('Organiser report');

  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [coordinatorModalOpen, setCoordinatorModalOpen] = useState(false);
  const [coordinatorNote, setCoordinatorNote] = useState('');

  const [bottomTab, setBottomTab] = useState<'history' | 'equipment'>('history');
  const [draftMessages, setDraftMessages] = useState<Partial<Record<AgentCaseId, string>>>({});
  const [lastSuccessBanner, setLastSuccessBanner] = useState<string | null>(null);

  const [eqOpen, setEqOpen] = useState(false);
  const [newEq, setNewEq] = useState({
    equipmentName: '4K Projector #1',
    venue: 'Amphitheatre',
    day: 1 as ScheduleDay,
    startHour: 15,
    endHour: 17,
    owner: 'Rohan Kulkarni',
  });

  // Permissions by role
  const canApplyPlan = role === 'Fest Head';
  const canReportOrResolve = role === 'Fest Head' || role === 'Coordinator';
  const canEditEquipment = role === 'Fest Head' || role === 'Coordinator';

  const analysis = buildAgentAnalysis(selectedCaseId, state);
  const passingOptions = analysis.evaluatedOptions.filter((e) => e.passes);
  const primaryOptions = analysis.evaluatedOptions.slice(0, 3);
  const extraOptions = analysis.evaluatedOptions.slice(3);

  const activeOptionId =
    selectedOptionByCase[selectedCaseId] ||
    passingOptions[0]?.option.id ||
    analysis.evaluatedOptions[0]?.option.id;
  const activeEval =
    analysis.evaluatedOptions.find((e) => e.option.id === activeOptionId) ||
    analysis.evaluatedOptions[0];

  const currentDraft = draftMessages[selectedCaseId] ?? analysis.messageDraft;

  // Live budget figures
  const totalBudget = state.budgetItems.reduce((sum, b) => sum + b.amounts[state.activePlan], 0);
  const totalSpent = state.budgetItems.reduce((sum, b) => sum + b.paid, 0);
  const spentPct = totalBudget > 0 ? Math.min(100, Math.round((totalSpent / totalBudget) * 100)) : 0;

  const stageAmt =
    findBudgetItem(state.budgetItems, 'stage')?.amounts[state.activePlan] ?? 160000;
  const reserveAmt =
    findBudgetItem(state.budgetItems, 'reserve')?.amounts[state.activePlan] ?? 0;
  const securityAmt =
    findBudgetItem(state.budgetItems, 'security')?.amounts[state.activePlan] ?? 80000;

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
    canApplyPlan &&
    !analysis.alreadyApplied &&
    activeEval.passes &&
    (!isEditingPlan || editValidation.passes);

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

  // Incoming Watch items with explicit source, time, severity, status
  const overdueVendors = state.vendors.filter((v) => v.status === 'Overdue');
  const overdueTasks = state.tasks.filter((t) => t.status === 'Overdue');
  const overdueApprovals = state.approvals.filter((a) => a.status === 'Overdue');
  const withdrawnSponsors = state.sponsors.filter((s) => s.status === 'Withdrawn');
  const openIncidents = state.incidents.filter((i) => i.status === 'Open');

  const soundVendor =
    state.vendors.find((v) => v.id === 'v1') ||
    state.vendors.find((v) => v.service.toLowerCase().includes('sound'));
  const rainRisk =
    state.risks.find((r) => r.id === 'r5') ||
    state.risks.find((r) => r.title.toLowerCase().includes('drizzle') || r.title.toLowerCase().includes('rain'));

  const incomingChanges = [
    {
      id: 'inc-vendor-cancel',
      title: 'Sound vendor cancelled for 12–14 Mar',
      source: 'Vendor update',
      time: '11:20 AM',
      severity: 'High' as const,
      status: soundVendor?.name === 'SoundWave Events' ? 'Resolved' : 'Open',
      targetCase: 'vendor-cancels' as AgentCaseId,
    },
    {
      id: 'inc-rain-65',
      title: '65% rain forecast for Day 1 evening (6–9 PM)',
      source: 'Weather forecast',
      time: '11:05 AM',
      severity: 'High' as const,
      status: rainRisk?.status === 'Mitigated' ? 'Resolved' : 'Open',
      targetCase: 'rain-forecast' as AgentCaseId,
    },
    {
      id: 'inc-finserve',
      title: 'FinServe India ₹2,00,000 sponsor risk / withdrawal',
      source: 'Organiser report',
      time: '10:40 AM',
      severity: 'High' as const,
      status: state.activePlan === 'save' && state.whatIfDecision === 'accepted' ? 'Resolved' : 'Reviewing',
      targetCase: 'sponsor-withdraws' as AgentCaseId,
    },
    ...withdrawnSponsors.map((s) => ({
      id: `sw-${s.id}`,
      title: `Sponsor withdrew: ${s.name} (${formatINR(s.promised)} shortfall)`,
      source: 'Organiser report',
      time: 'Today',
      severity: 'High' as const,
      status: 'Open',
      targetCase: 'sponsor-withdraws' as AgentCaseId,
    })),
    ...overdueVendors.map((v) => ({
      id: `dv-${v.id}`,
      title: `Vendor quote overdue: ${v.name} (deadline ${v.deadline})`,
      source: 'Missed deadline',
      time: v.deadline,
      severity: 'High' as const,
      status: 'Open',
      targetCase: 'vendor-cancels' as AgentCaseId,
    })),
    ...overdueTasks.map((t) => ({
      id: `dt-${t.id}`,
      title: `Task overdue: ${t.title} (${t.owner})`,
      source: 'Missed deadline',
      time: t.due,
      severity: 'Medium' as const,
      status: 'Open',
      targetCase: 'vendor-cancels' as AgentCaseId,
    })),
    ...overdueApprovals.map((a) => ({
      id: `da-${a.id}`,
      title: `Approval overdue: ${a.title} (${a.amountOrType})`,
      source: 'Missed deadline',
      time: 'Today',
      severity: 'Medium' as const,
      status: 'Open',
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
  const urgentCount =
    overdueVendors.length +
    overdueTasks.length +
    overdueApprovals.length +
    withdrawnSponsors.length +
    openIncidents.length;

  const handleSelectCase = (id: AgentCaseId) => {
    setSelectedCaseId(id);
    setIsEditingPlan(false);
    setShowExtraOptions(false);
    setEditedCoverCost(25000);
    setEditedQuote(178000);
  };

  const handleReportSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!reportText.trim()) return;
    const matched = matchCaseFromText(reportText);
    setLastUpdatedLabel(
      `${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} · 22 Dec 2026`
    );
    if (matched) {
      handleSelectCase(matched);
      setReportModalOpen(false);
      showToast(
        `${reportSource} logged — matched "${CASE_PRESETS.find((c) => c.id === matched)?.label}".`,
        'green'
      );
    } else {
      setReportModalOpen(false);
      sendChatMessage(reportText);
      setChatOpen(true);
    }
    setReportText('');
  };

  const handleCopyDraft = async () => {
    try {
      await navigator.clipboard.writeText(currentDraft);
      showToast('Message draft copied. Nothing was sent automatically.', 'green');
    } catch {
      showToast('Draft ready to copy.', 'neutral');
    }
  };

  const handleConfirmApply = () => {
    if (!canAccept) return;
    if (selectedCaseId === 'vendor-cancels') {
      const chosenVendor = activeEval.option.vendorName || 'SoundWave Events';
      const chosenQuote = isEditingPlan ? editedQuote : activeEval.option.vendorQuote ?? 178000;
      applyAgentCase(selectedCaseId, analysis.watchTrigger, {
        vendorName: chosenVendor,
        vendorQuote: chosenQuote,
      });
      setLastSuccessBanner(
        `Updated Vendors & Budget: Booked ${chosenVendor} at ${formatINR(chosenQuote)}. Draft message is ready below — nothing was sent automatically.`
      );
    } else if (selectedCaseId === 'rain-forecast') {
      const cost = isEditingPlan ? editedCoverCost : 25000;
      applyAgentCase(selectedCaseId, analysis.watchTrigger, { coverCost: cost });
      setLastSuccessBanner(
        `Updated Logistics, Campus map & Risks: Approved Main Ground covers (${formatINR(cost)} from Reserve). Draft message is ready below.`
      );
    } else {
      applyAgentCase(selectedCaseId, analysis.watchTrigger);
      setLastSuccessBanner(
        'Updated Budget, Vendors & Sponsors: Switched to Save Money (₹6,00,000). Draft message is ready below.'
      );
    }
    setLastUpdatedLabel(
      `${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} · 22 Dec 2026`
    );
    setConfirmModalOpen(false);
    setIsEditingPlan(false);
  };

  const activeLoopStep = analysis.alreadyApplied ? 5 : 4;

  return (
    <AppShell
      title="Re-plan & Watch"
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden text-[12px] text-[#4B5563] sm:inline tabular-nums">
            {APP_TODAY_LABEL}
          </span>
          {canReportOrResolve && (
            <button
              type="button"
              onClick={() => setReportModalOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white hover:bg-[#1A42B8] sm:min-h-[38px]"
            >
              <Plus className="h-4 w-4" strokeWidth={2} />
              <span>Report a change</span>
            </button>
          )}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Role & State Controls Bar (WCAG accessible, plain utility controls) */}
        <section
          aria-label="Role and page view controls"
          className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#E5E7EB] bg-white px-4 py-2.5 text-[12px]"
        >
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[#4B5563] tabular-nums">Last updated: {lastUpdatedLabel}</span>
            <span className="hidden h-3.5 w-px bg-[#E5E7EB] sm:inline-block" />
            <div className="flex items-center gap-1.5">
              <label htmlFor="role-select" className="font-medium text-[#374151]">
                Role:
              </label>
              <select
                id="role-select"
                value={role}
                onChange={(e) => setRole(e.target.value as UserRole)}
                className="min-h-[36px] rounded-[6px] border border-[#D1D5DB] bg-white pl-2.5 text-[12px] font-medium text-[#111827]"
              >
                <option value="Fest Head">Fest Head (Admin)</option>
                <option value="Coordinator">Coordinator</option>
                <option value="Viewer">Viewer (Read-only)</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="state-select" className="font-medium text-[#374151]">
              View state:
            </label>
            <select
              id="state-select"
              value={viewState}
              onChange={(e) => setViewState(e.target.value as ViewState)}
              className="min-h-[36px] rounded-[6px] border border-[#D1D5DB] bg-white pl-2.5 text-[12px] font-medium text-[#111827]"
            >
              <option value="live">Live data</option>
              <option value="loading">Loading</option>
              <option value="empty">Empty (No alerts)</option>
              <option value="error">Error</option>
            </select>
            <button
              type="button"
              onClick={() => setChatOpen(true)}
              className="min-h-[36px] rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Open AI Chat
            </button>
          </div>
        </section>

        {/* No-Permission Notice when Viewer or Coordinator */}
        {role === 'Viewer' && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[6px] border border-[#D1D5DB] bg-[#F3F4F6] px-4 py-3 text-[13px] text-[#374151]"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#4B5563]" strokeWidth={1.75} />
            <span>
              <strong>Read-only permission (Viewer):</strong> You can inspect incoming changes,
              rules, and history. Switch to Fest Head or Coordinator to report, edit, or apply
              changes.
            </span>
          </div>
        )}

        {role === 'Coordinator' && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-[13px] text-[#92400E]"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>
              <strong>Coordinator role:</strong> You can report changes, resolve incidents, book
              equipment, and escalate to Fest Head. Applying final budget changes requires Fest
              Head permission.
            </span>
          </div>
        )}

        {/* Loading State */}
        {viewState === 'loading' && (
          <section className="space-y-4 rounded-[6px] border border-[#E5E7EB] bg-white p-6" aria-busy="true">
            <div className="h-5 w-48 animate-pulse rounded bg-[#E5E7EB]" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-24 animate-pulse rounded-[6px] bg-[#F3F4F6]" />
              ))}
            </div>
            <div className="h-56 animate-pulse rounded-[6px] bg-[#F3F4F6]" />
            <p className="text-[13px] text-[#4B5563]">
              Checking Budget, Schedule, Vendors, Volunteers, and Risks against rules...
            </p>
          </section>
        )}

        {/* Error State */}
        {viewState === 'error' && (
          <section
            role="alert"
            className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-6"
          >
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#B91C1C]" strokeWidth={1.75} />
              <div>
                <h2 className="text-[18px] font-semibold text-[#111827]">
                  Could not sync Watch data
                </h2>
                <p className="mt-1 text-[14px] text-[#7F1D1D]">
                  Error: Live schedule and vendor feed timed out. Your saved budget and change
                  history are safe.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setViewState('live');
                    setLastUpdatedLabel(
                      `${new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })} · 22 Dec 2026`
                    );
                    showToast('Watch synced cleanly.', 'green');
                  }}
                  className="mt-4 min-h-[44px] rounded-[6px] bg-[#1F4FD8] px-4 text-[14px] font-medium text-white hover:bg-[#1A42B8]"
                >
                  Retry Watch check
                </button>
              </div>
            </div>
          </section>
        )}

        {/* Empty State */}
        {viewState === 'empty' && (
          <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[6px] border border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]">
              <CheckCircle2 className="h-5 w-5" strokeWidth={1.75} />
            </div>
            <h2 className="mt-3 text-[18px] font-semibold text-[#111827]">
              No active disruptions or missed deadlines
            </h2>
            <p className="mx-auto mt-1 max-w-[440px] text-[14px] text-[#4B5563]">
              All deadlines, venues, vendors, and volunteer shifts satisfy your fest rules. Report a
              new change if plans shift.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {canReportOrResolve && (
                <button
                  type="button"
                  onClick={() => {
                    setViewState('live');
                    setReportModalOpen(true);
                  }}
                  className="min-h-[44px] rounded-[6px] bg-[#1F4FD8] px-4 text-[14px] font-medium text-white hover:bg-[#1A42B8]"
                >
                  Report a change
                </button>
              )}
              <button
                type="button"
                onClick={() => setViewState('live')}
                className="min-h-[44px] rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[14px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
              >
                Return to live view
              </button>
            </div>
          </section>
        )}

        {/* Live View */}
        {viewState === 'live' && (
          <>
            {/* Success State Banner after Applying */}
            {lastSuccessBanner && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-3 text-[13px] text-[#166534]"
              >
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
                  <span className="font-medium">{lastSuccessBanner}</span>
                </div>
                {state.changeHistory[0] && canApplyPlan && (
                  <button
                    type="button"
                    onClick={() => {
                      undoHistoryEntry(state.changeHistory[0].id);
                      setLastSuccessBanner(null);
                    }}
                    className="min-h-[36px] rounded-[6px] border border-[#BBF7D0] bg-white px-3 text-[12px] font-medium text-[#166534] hover:bg-[#F0FDF4]"
                  >
                    Undo last change
                  </button>
                )}
              </div>
            )}

            {/* 5-Step Agent Loop Bar */}
            <section
              aria-label="Agent loop progress"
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
                      <div className="truncate text-[11px] text-[#4B5563]">{step.desc}</div>
                    </div>
                  </div>
                );
              })}
            </section>

            {/* SECTION ORDER: 1. URGENT ALERTS & WATCH PANEL */}
            <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F7F8FA] px-4 py-3">
                <div className="flex items-center gap-2">
                  <AlertCircle
                    className={`h-4 w-4 shrink-0 ${
                      urgentCount > 0 ? 'text-[#B91C1C]' : 'text-[#166534]'
                    }`}
                    strokeWidth={1.75}
                  />
                  <h2 className="text-[18px] font-semibold text-[#111827]">
                    Watch — Urgent alerts & incoming changes
                  </h2>
                </div>
                <StatusBadge
                  label={`${urgentCount} urgent`}
                  tone={urgentCount > 0 ? 'red' : 'green'}
                />
              </div>

              {/* Open Mobile Incidents if any */}
              {openIncidents.length > 0 && (
                <div className="grid grid-cols-1 gap-2 border-b border-[#E5E7EB] bg-[#FEF2F2]/40 p-3 md:grid-cols-2">
                  {openIncidents.map((inc) => (
                    <div
                      key={inc.id}
                      className="flex items-center justify-between gap-3 rounded-[6px] border border-[#FECACA] border-l-4 border-l-[#DC2626] bg-white px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <StatusBadge label="Mobile incident" tone="red" />
                          <span className="text-[12px] text-[#4B5563] tabular-nums">
                            {inc.reportedAt} · {inc.venue}
                          </span>
                        </div>
                        <p className="mt-1 truncate text-[13px] font-medium text-[#111827]">
                          {inc.category}: {inc.note}
                        </p>
                      </div>
                      {canReportOrResolve && (
                        <button
                          type="button"
                          onClick={() => resolveIncident(inc.id)}
                          className="min-h-[38px] shrink-0 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                        >
                          Resolve
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Incoming Changes Table (source, time, severity, status) */}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[14px]">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                      <th className="px-4 py-2.5">Change or alert</th>
                      <th className="px-3 py-2.5">Source</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Time</th>
                      <th className="px-3 py-2.5">Severity</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {incomingChanges.map((item) => (
                      <tr
                        key={item.id}
                        className={
                          selectedCaseId === item.targetCase && item.status === 'Open'
                            ? 'bg-[#EEF2FF]/45'
                            : 'hover:bg-[#F7F8FA]'
                        }
                      >
                        <td className="px-4 py-3 font-medium text-[#111827]">{item.title}</td>
                        <td className="px-3 py-3 whitespace-nowrap text-[#4B5563]">{item.source}</td>
                        <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                          {item.time}
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge
                            label={item.severity}
                            tone={item.severity === 'High' ? 'red' : 'amber'}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge
                            label={item.status}
                            tone={
                              item.status === 'Resolved'
                                ? 'green'
                                : item.status === 'Reviewing'
                                ? 'amber'
                                : 'red'
                            }
                          />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleSelectCase(item.targetCase)}
                            className="min-h-[36px] text-[13px] font-medium text-[#1F4FD8] hover:underline"
                          >
                            Check & re-plan
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Quick Change Report Input + 3 Core Case Presets */}
              <div className="border-t border-[#E5E7EB] bg-[#F7F8FA] p-4">
                <form onSubmit={handleReportSubmit} className="flex flex-wrap gap-2">
                  <label htmlFor="quick-watch-input" className="sr-only">
                    Report a change
                  </label>
                  <input
                    id="quick-watch-input"
                    type="text"
                    disabled={!canReportOrResolve}
                    placeholder='Report a change (e.g. "rain expected", "vendor cancelled", "sponsor withdrew")...'
                    value={reportText}
                    onChange={(e) => setReportText(e.target.value)}
                    className="min-h-[44px] min-w-[220px] flex-1 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[14px] text-[#111827] placeholder:text-[#6B7280] disabled:bg-[#F3F4F6] sm:min-h-[38px]"
                  />
                  {canReportOrResolve && (
                    <button
                      type="submit"
                      className="min-h-[44px] rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6] sm:min-h-[38px]"
                    >
                      Run Watch
                    </button>
                  )}
                </form>

                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {CASE_PRESETS.map((c) => {
                    const active = c.id === selectedCaseId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handleSelectCase(c.id)}
                        className={`min-h-[44px] rounded-[6px] border px-3.5 py-2.5 text-left transition-colors ${
                          active
                            ? 'border-2 border-[#1F4FD8] bg-white'
                            : 'border-[#D1D5DB] bg-white hover:border-[#1F4FD8]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[14px] font-semibold ${
                              active ? 'text-[#1F4FD8]' : 'text-[#111827]'
                            }`}
                          >
                            {c.label}
                          </span>
                          {active && <StatusBadge label="Active" tone="neutral" />}
                        </div>
                        <div className="mt-0.5 text-[12px] text-[#4B5563]">{c.shortTrigger}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* SECTION ORDER: 2. KEY FIGURES */}
            <section
              aria-label="Key figures"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
            >
              {/* Budget: Horizontal bar of allocated against spent */}
              <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
                <div className="text-[12px] font-medium text-[#4B5563]">
                  Budget allocated vs spent
                </div>
                <div className="mt-1 text-[20px] font-semibold text-[#111827] tabular-nums">
                  {formatINR(totalSpent)} / {formatINR(totalBudget)}
                </div>
                <div className="mt-2 h-2.5 w-full overflow-hidden rounded-[4px] bg-[#E5E7EB]">
                  <div
                    className="h-full bg-[#1F4FD8]"
                    style={{ width: `${spentPct}%` }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between text-[12px] text-[#4B5563] tabular-nums">
                  <span>Spent: {spentPct}%</span>
                  <span>Left: {formatINR(Math.max(0, totalBudget - totalSpent))}</span>
                </div>
              </div>

              <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
                <div className="text-[12px] font-medium text-[#4B5563]">Reserve available</div>
                <div className="mt-1 text-[20px] font-semibold text-[#111827] tabular-nums">
                  {formatINR(reserveAmt)}
                </div>
                <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-[4px] bg-[#E5E7EB]">
                  {plannedReserveDraw > 0 && (
                    <div
                      className="h-full bg-[#D97706]"
                      style={{ width: `${reserveDrawPct}%` }}
                    />
                  )}
                  <div
                    className="h-full bg-[#16A34A]"
                    style={{ width: `${Math.max(0, 100 - reserveDrawPct)}%` }}
                  />
                </div>
                <div className="mt-1.5 flex justify-between text-[12px] text-[#4B5563] tabular-nums">
                  <span>Draw: {formatINR(plannedReserveDraw)}</span>
                  <span>After: {formatINR(reserveAfter)}</span>
                </div>
              </div>

              <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#4B5563]">
                    Safety & medical floor
                  </span>
                  <StatusBadge label="Protected" tone="green" />
                </div>
                <div className="mt-1 text-[20px] font-semibold text-[#111827] tabular-nums">
                  {formatINR(securityAmt)}
                </div>
                <div className="mt-2 flex items-center gap-1 text-[12px] text-[#166534]">
                  <Lock className="h-3.5 w-3.5" />
                  <span>Never cut by any option</span>
                </div>
              </div>

              <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-medium text-[#4B5563]">
                    Shared gear clashes
                  </span>
                  <StatusBadge
                    label={eqConflicts > 0 ? 'Conflict' : 'Clear'}
                    tone={eqConflicts > 0 ? 'red' : 'green'}
                  />
                </div>
                <div className="mt-1 text-[20px] font-semibold text-[#111827] tabular-nums">
                  {eqConflicts} booking{eqConflicts === 1 ? '' : 's'}
                </div>
                <div className="mt-2 text-[12px] text-[#4B5563] tabular-nums">
                  {state.equipmentBookings.length} total equipment slots
                </div>
              </div>
            </section>

            {/* SECTION ORDER: 3. MAIN CONTENT — RE-PLAN VIEW */}
            <section className="space-y-4 rounded-[6px] border border-[#E5E7EB] bg-white p-4 sm:p-5">
              {/* What happened + Affected Modules Dependency Flow */}
              <div className="border-b border-[#E5E7EB] pb-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="text-[18px] font-semibold text-[#111827]">
                      Re-plan: {analysis.label}
                    </h2>
                    <p className="mt-1 text-[14px] text-[#374151]">{analysis.watchTrigger}</p>
                  </div>
                  {analysis.alreadyApplied && <StatusBadge label="Applied" tone="green" />}
                </div>

                {/* Simple dependency flow of affected modules */}
                <div className="mt-4">
                  <div className="text-[12px] font-medium text-[#4B5563]">
                    Dependency check across modules
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {ALL_MODULES.map((mod, idx) => {
                      const affected = analysis.affectedModules.includes(mod);
                      return (
                        <div key={mod} className="flex items-center gap-2">
                          <div
                            className={`flex items-center gap-2 rounded-[6px] border px-3 py-1.5 text-[12px] font-medium ${
                              affected
                                ? 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]'
                                : 'border-[#E5E7EB] bg-[#F7F8FA] text-[#4B5563]'
                            }`}
                          >
                            <span>{mod}</span>
                            <span className="font-semibold">
                              {affected ? 'Affected' : 'Unchanged'}
                            </span>
                          </div>
                          {idx < ALL_MODULES.length - 1 && (
                            <ChevronRight className="hidden h-4 w-4 text-[#9CA3AF] sm:block" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Check details + Case Visual */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-4 lg:col-span-5">
                  <h3 className="text-[14px] font-semibold text-[#111827]">
                    Affected details
                  </h3>
                  <dl className="mt-2.5 divide-y divide-[#E5E7EB] text-[13px]">
                    {(
                      [
                        { label: 'Money', text: analysis.affected.money, icon: Wallet },
                        { label: 'Venues', text: analysis.affected.venues, icon: MapPin },
                        { label: 'Vendors', text: analysis.affected.vendors, icon: Store },
                        { label: 'Volunteers', text: analysis.affected.volunteers, icon: Users },
                        { label: 'Timings', text: analysis.affected.timings, icon: Clock },
                      ] as const
                    ).map(({ label, text, icon: Icon }) => (
                      <div key={label} className="flex items-start gap-2.5 py-2">
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[#4B5563]" strokeWidth={1.75} />
                        <div className="min-w-0">
                          <dt className="text-[12px] font-medium text-[#4B5563]">{label}</dt>
                          <dd className="text-[#111827] tabular-nums">{text}</dd>
                        </div>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="space-y-3 lg:col-span-7">
                  {/* Case Visuals (Schedule timeline / Capacity bar / Budget bar) */}
                  {selectedCaseId === 'vendor-cancels' && (
                    <div className="rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <span className="font-semibold text-[#111827]">
                          Schedule check: Vendor arrival vs 9:00 AM setup
                        </span>
                        <span className="text-[#4B5563] tabular-nums">8:00 AM – 11:00 AM</span>
                      </div>
                      <div className="relative mt-3 rounded-[6px] border border-[#E5E7EB] bg-white px-3 py-3">
                        <div className="mb-2 flex items-center gap-2 text-[12px] font-semibold text-[#B91C1C]">
                          <span className="h-2 w-2 rounded-full bg-[#DC2626]" />
                          <span>Setup cutoff: 9:00 AM (Main Ground)</span>
                        </div>
                        <div className="grid grid-cols-1 gap-2 text-[12px] tabular-nums sm:grid-cols-3">
                          <div className="rounded-[6px] border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1.5 text-[#166534]">
                            8:15 AM · AudioCraft (Pass)
                          </div>
                          <div className="rounded-[6px] border border-[#BBF7D0] bg-[#F0FDF4] px-2.5 py-1.5 text-[#166534]">
                            8:30 AM · SoundWave (Pass)
                          </div>
                          <div className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-[#B91C1C]">
                            10:30 AM · Metro (Fail: Late)
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {selectedCaseId === 'rain-forecast' && (
                    <div className="rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <span className="font-semibold text-[#111827]">
                          Venue capacity check (2,000 concert crowd)
                        </span>
                        <span className="text-[#4B5563] tabular-nums">Rule: max capacity</span>
                      </div>
                      <div className="mt-3 space-y-2.5 text-[12px] tabular-nums">
                        <div>
                          <div className="flex justify-between">
                            <span className="font-medium text-[#111827]">Main Ground (Outdoor)</span>
                            <span className="font-medium text-[#166534]">2,000 / 2,000 cap (Pass)</span>
                          </div>
                          <div className="mt-1 h-2.5 w-full rounded-[4px] bg-[#E5E7EB]">
                            <div className="h-full w-full rounded-[4px] bg-[#16A34A]" />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between">
                            <span className="font-medium text-[#111827]">Auditorium (Indoor)</span>
                            <span className="font-medium text-[#B91C1C]">
                              2,000 / 600 cap (Fail: +1,400 over)
                            </span>
                          </div>
                          <div className="mt-1 h-2.5 w-full rounded-[4px] bg-[#E5E7EB]">
                            <div className="h-full w-[30%] rounded-[4px] bg-[#DC2626]" />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {selectedCaseId === 'sponsor-withdraws' && (
                    <div className="rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                        <span className="font-semibold text-[#111827]">
                          Budget rebalance (₹8,00,000 to ₹6,00,000)
                        </span>
                        <span className="font-medium text-[#166534]">
                          Safety & Reserve 100% protected
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-4 gap-2 text-center text-[11px] tabular-nums sm:grid-cols-7">
                        {[
                          { name: 'Artists', pct: 67, amt: '₹1.6L', locked: false },
                          { name: 'Stage', pct: 75, amt: '₹1.2L', locked: false },
                          { name: 'Food', pct: 70, amt: '₹0.7L', locked: false },
                          { name: 'Safety', pct: 100, amt: '₹0.8L', locked: true },
                          { name: 'Mktg', pct: 50, amt: '₹0.3L', locked: false },
                          { name: 'Logis.', pct: 75, amt: '₹0.6L', locked: false },
                          { name: 'Resv.', pct: 100, amt: '₹0.8L', locked: true },
                        ].map((col) => (
                          <div
                            key={col.name}
                            className="rounded-[6px] border border-[#E5E7EB] bg-white p-2"
                          >
                            <div className="mx-auto flex h-10 w-3 items-end rounded-[2px] bg-[#E5E7EB]">
                              <div
                                className={`w-full rounded-[2px] ${
                                  col.locked ? 'bg-[#16A34A]' : 'bg-[#1F4FD8]'
                                }`}
                                style={{ height: `${col.pct}%` }}
                              />
                            </div>
                            <div className="mt-1 font-semibold text-[#111827]">{col.amt}</div>
                            <div className="text-[#4B5563]">{col.name}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Before and After Values Table */}
                  <div className="overflow-hidden rounded-[6px] border border-[#E5E7EB]">
                    <div className="border-b border-[#E5E7EB] bg-[#F7F8FA] px-4 py-2.5 text-[12px] font-semibold text-[#111827]">
                      Before and after comparison ({activeEval.option.title})
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-[13px]">
                        <thead>
                          <tr className="border-b border-[#E5E7EB] bg-white text-[12px] font-medium text-[#4B5563]">
                            <th className="px-4 py-2">Item</th>
                            <th className="px-3 py-2 text-right">Before</th>
                            <th className="px-3 py-2 text-right">After</th>
                            <th className="px-4 py-2 text-right">Change</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E5E7EB]">
                          {activeEval.beforeAfter.map((row) => (
                            <tr key={row.label}>
                              <td className="px-4 py-2 font-medium text-[#111827]">{row.label}</td>
                              <td className="px-3 py-2 text-right text-[#4B5563] tabular-nums">
                                {row.before}
                              </td>
                              <td className="px-3 py-2 text-right font-semibold text-[#111827] tabular-nums">
                                {row.after}
                              </td>
                              <td className="px-4 py-2 text-right">
                                <StatusBadge label={row.delta} tone={row.tone} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </div>

              {/* Human Escalation Banner + Ask a coordinator */}
              {(analysis.humanEscalationNote || passingOptions.length === 0) && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3">
                  <div className="text-[13px] font-medium text-[#92400E]">
                    <strong>Human decision needed:</strong>{' '}
                    {analysis.humanEscalationNote ||
                      'No option passes every rule automatically. Ask a coordinator before changing plans.'}
                  </div>
                  {canReportOrResolve && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoordinatorNote(analysis.humanEscalationNote || '');
                        setCoordinatorModalOpen(true);
                      }}
                      className="min-h-[40px] shrink-0 rounded-[6px] border border-[#FDE68A] bg-white px-3.5 text-[13px] font-medium text-[#92400E] hover:bg-[#FEF3C7]"
                    >
                      Ask a coordinator
                    </button>
                  )}
                </div>
              )}

              {/* Up to 3 Options with Pass/Fail Rule Checks */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[14px] font-semibold text-[#111827]">
                    Options & rule checks
                  </h3>
                  <div className="flex items-center gap-3 text-[12px]">
                    <button
                      type="button"
                      onClick={() => setShowRetryLog((v) => !v)}
                      className="inline-flex items-center gap-1 font-medium text-[#1F4FD8] hover:underline"
                    >
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          showRetryLog ? 'rotate-180' : ''
                        }`}
                      />
                      <span>Rule check & retry log</span>
                    </button>
                    {extraOptions.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowExtraOptions((v) => !v)}
                        className="font-medium text-[#4B5563] hover:text-[#111827] hover:underline"
                      >
                        {showExtraOptions
                          ? 'Hide extra blocked option'
                          : `Show ${extraOptions.length} more blocked option`}
                      </button>
                    )}
                  </div>
                </div>

                {showRetryLog && (
                  <div className="mt-2 rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-3">
                    <ol className="space-y-1 text-[12px] text-[#374151] tabular-nums">
                      {analysis.retryTrace.map((line, i) => (
                        <li key={i}>
                          {i + 1}. {line}
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">
                  {(showExtraOptions ? analysis.evaluatedOptions : primaryOptions).map(
                    ({ option, passes, costImpact, timeImpact, ruleMatrix }) => {
                      const isSelected = activeEval.option.id === option.id;
                      return (
                        <div
                          key={option.id}
                          role="button"
                          tabIndex={0}
                          aria-disabled={!passes}
                          aria-pressed={isSelected}
                          onKeyDown={(e) => {
                            if ((e.key === 'Enter' || e.key === ' ') && passes) {
                              e.preventDefault();
                              setSelectedOptionByCase((prev) => ({
                                ...prev,
                                [selectedCaseId]: option.id,
                              }));
                              if (option.vendorQuote) setEditedQuote(option.vendorQuote);
                            }
                          }}
                          onClick={() => {
                            if (!passes) {
                              showToast(
                                'Failed options cannot be accepted. Choose a passing option or Ask a coordinator.',
                                'red'
                              );
                              return;
                            }
                            setSelectedOptionByCase((prev) => ({
                              ...prev,
                              [selectedCaseId]: option.id,
                            }));
                            if (option.vendorQuote) setEditedQuote(option.vendorQuote);
                          }}
                          className={`flex flex-col justify-between rounded-[6px] border p-4 transition-colors ${
                            !passes
                              ? 'cursor-not-allowed border-[#FECACA] bg-[#FEF2F2]/40'
                              : isSelected
                              ? 'cursor-pointer border-2 border-[#1F4FD8] bg-[#EEF2FF]/45'
                              : 'cursor-pointer border-[#D1D5DB] bg-white hover:border-[#1F4FD8]'
                          }`}
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <span className="text-[14px] font-semibold text-[#111827]">
                                {option.title}
                              </span>
                              <StatusBadge
                                label={passes ? 'Pass' : 'Fail'}
                                tone={passes ? 'green' : 'red'}
                              />
                            </div>

                            <div className="mt-2 flex flex-wrap gap-2 text-[12px] tabular-nums">
                              <span className="rounded-[4px] border border-[#E5E7EB] bg-[#F7F8FA] px-2 py-0.5 font-medium text-[#111827]">
                                Cost: {costImpact}
                              </span>
                              <span className="rounded-[4px] border border-[#E5E7EB] bg-[#F7F8FA] px-2 py-0.5 font-medium text-[#111827]">
                                Time: {timeImpact}
                              </span>
                            </div>

                            <p className="mt-2 text-[13px] text-[#374151] tabular-nums">
                              {option.summary}
                            </p>
                            <p className="mt-1.5 text-[12px] text-[#4B5563]">
                              <strong className="font-medium text-[#111827]">Trade-off:</strong>{' '}
                              {option.tradeOff}
                            </p>
                          </div>

                          {/* 4 Explicit Rule Checks (Pass / Fail) */}
                          <ul className="mt-3 space-y-1.5 border-t border-[#E5E7EB] pt-3 text-[12px]">
                            {ruleMatrix.map((rule) => (
                              <li
                                key={rule.label}
                                className="flex items-start justify-between gap-2"
                              >
                                <span className="text-[#374151]">{rule.label}</span>
                                <StatusBadge
                                  label={rule.pass ? 'Pass' : 'Fail'}
                                  tone={rule.pass ? 'green' : 'red'}
                                />
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    }
                  )}
                </div>
              </div>

              {/* Step 4 & 5: Ask (Accept / Edit / Reject) + Draft Message */}
              <div className="rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[14px] font-semibold text-[#111827]">
                      Confirm decision & message draft
                    </h3>
                    <p className="mt-0.5 text-[12px] text-[#4B5563]">
                      Selected: <strong className="text-[#111827]">{activeEval.option.title}</strong>{' '}
                      · Draft for: {analysis.messageRecipient}
                    </p>
                  </div>
                  {(selectedCaseId === 'vendor-cancels' || selectedCaseId === 'rain-forecast') &&
                    !analysis.alreadyApplied &&
                    canApplyPlan && (
                      <button
                        type="button"
                        onClick={() => setIsEditingPlan((v) => !v)}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span>{isEditingPlan ? 'Done editing' : 'Edit'}</span>
                      </button>
                    )}
                </div>

                {isEditingPlan && canApplyPlan && (
                  <div className="mt-3 rounded-[6px] border border-[#D1D5DB] bg-white p-3">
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
                            className="mt-1 min-h-[40px] w-48 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] tabular-nums"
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
                          className="mt-1 min-h-[40px] w-48 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] tabular-nums"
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

                <label htmlFor="agent-msg-draft" className="sr-only">
                  Message draft to affected people
                </label>
                <textarea
                  id="agent-msg-draft"
                  rows={3}
                  readOnly={!canReportOrResolve}
                  value={currentDraft}
                  onChange={(e) =>
                    setDraftMessages({ ...draftMessages, [selectedCaseId]: e.target.value })
                  }
                  className="mt-3 w-full rounded-[6px] border border-[#D1D5DB] bg-white p-3 text-[13px] leading-5 text-[#111827]"
                />

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[12px] text-[#4B5563]">
                    Nothing is sent automatically. Copy the draft to send manually after accepting.
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopyDraft}
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] border border-[#D1D5DB] bg-white px-3.5 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6] sm:min-h-[38px]"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy message</span>
                    </button>

                    {canApplyPlan && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setIsEditingPlan(false);
                            showToast('Option rejected. No changes made.', 'amber');
                          }}
                          className="min-h-[44px] rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6] sm:min-h-[38px]"
                        >
                          Reject
                        </button>
                        <button
                          type="button"
                          disabled={!canAccept}
                          onClick={() => setConfirmModalOpen(true)}
                          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:cursor-not-allowed disabled:opacity-45 sm:min-h-[38px]"
                        >
                          <CheckCircle2 className="h-4 w-4" strokeWidth={1.75} />
                          <span>
                            {analysis.alreadyApplied
                              ? 'Already applied'
                              : !activeEval.passes
                              ? 'Blocked by rules'
                              : 'Accept'}
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* SECTION ORDER: 4. HISTORY & SHARED EQUIPMENT TRACKER */}
            <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-4">
                <div className="flex gap-6">
                  <button
                    type="button"
                    onClick={() => setBottomTab('history')}
                    className={`-mb-px min-h-[44px] border-b-2 py-2.5 text-[14px] font-semibold ${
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
                    className={`-mb-px min-h-[44px] border-b-2 py-2.5 text-[14px] font-semibold ${
                      bottomTab === 'equipment'
                        ? 'border-[#1F4FD8] text-[#1F4FD8]'
                        : 'border-transparent text-[#4B5563] hover:text-[#111827]'
                    }`}
                  >
                    Shared equipment tracker ({state.equipmentBookings.length})
                    {eqConflicts > 0 ? ` · ${eqConflicts} clash` : ''}
                  </button>
                </div>

                {bottomTab === 'equipment' && canEditEquipment && (
                  <button
                    type="button"
                    onClick={() => setEqOpen(true)}
                    className="my-1.5 min-h-[38px] rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                  >
                    Book equipment
                  </button>
                )}
              </div>

              {bottomTab === 'history' ? (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[14px]">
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
                          <td colSpan={5} className="px-4 py-8 text-center text-[#4B5563]">
                            No changes applied yet. Accept a re-plan option above to log it with
                            one-click Undo.
                          </td>
                        </tr>
                      ) : (
                        state.changeHistory.map((entry, idx) => (
                          <tr key={entry.id} className="hover:bg-[#F7F8FA]">
                            <td className="px-4 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                              {entry.timestamp}
                            </td>
                            <td className="px-3 py-3 font-medium text-[#111827]">{entry.who}</td>
                            <td className="px-3 py-3 font-semibold text-[#111827]">{entry.what}</td>
                            <td className="px-3 py-3 text-[#4B5563]">{entry.why}</td>
                            <td className="px-4 py-3 text-right">
                              {idx === 0 && canApplyPlan ? (
                                <button
                                  type="button"
                                  onClick={() => {
                                    undoHistoryEntry(entry.id);
                                    setLastSuccessBanner(null);
                                  }}
                                  className="inline-flex min-h-[36px] items-center gap-1 text-[13px] font-medium text-[#1F4FD8] hover:underline"
                                >
                                  <RotateCcw className="h-3.5 w-3.5" />
                                  <span>Undo</span>
                                </button>
                              ) : (
                                <span className="text-[12px] text-[#6B7280]">
                                  {idx === 0 ? 'Fest Head required' : 'Undo latest first'}
                                </span>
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
                  <div className="border-b border-[#E5E7EB] bg-[#F7F8FA] px-4 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                      <span className="font-semibold text-[#111827]">
                        Equipment timeline (9 AM – 9 PM)
                      </span>
                      <span className="text-[#4B5563]">
                        Red bars show double-booked gear
                      </span>
                    </div>
                    <div className="mt-2 space-y-1.5">
                      {state.equipmentBookings.map((eq) => {
                        const conflict = isEquipmentDoubleBooked(eq.id);
                        const leftPct = ((eq.startHour - 9) / 12) * 100;
                        const widthPct = ((eq.endHour - eq.startHour) / 12) * 100;
                        return (
                          <div
                            key={eq.id}
                            className="grid grid-cols-1 items-center gap-1.5 sm:grid-cols-[180px_1fr] sm:gap-3"
                          >
                            <span className="truncate text-[12px] font-medium text-[#374151]">
                              {eq.equipmentName} ({eq.venue})
                            </span>
                            <div className="relative h-6 rounded-[4px] border border-[#E5E7EB] bg-white">
                              <div
                                style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                className={`absolute bottom-0.5 top-0.5 flex items-center rounded-[3px] px-1.5 text-[11px] font-medium tabular-nums ${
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
                    <table className="w-full border-collapse text-left text-[14px]">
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
                                {canEditEquipment && (
                                  <button
                                    type="button"
                                    aria-label={`Remove ${eq.equipmentName}`}
                                    onClick={() => deleteEquipmentBooking(eq.id)}
                                    className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded text-[#4B5563] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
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
          </>
        )}
      </div>

      {/* Report a Change Modal */}
      <Modal
        open={reportModalOpen}
        title="Report a change"
        subtitle="Watch checks Budget, Schedule, Vendors, Volunteers, and Risks immediately."
        onClose={() => setReportModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setReportModalOpen(false)}
              className="min-h-[40px] rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="report-change-modal-form"
              className="min-h-[40px] rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Check & re-plan
            </button>
          </>
        }
      >
        <form id="report-change-modal-form" onSubmit={handleReportSubmit} className="space-y-3">
          <div>
            <label htmlFor="rep-source" className="block text-[13px] font-medium text-[#111827]">
              Source
            </label>
            <select
              id="rep-source"
              value={reportSource}
              onChange={(e) =>
                setReportSource(
                  e.target.value as 'Organiser report' | 'Vendor update' | 'Weather forecast'
                )
              }
              className="mt-1 min-h-[40px] w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
            >
              <option value="Organiser report">Organiser report</option>
              <option value="Vendor update">Vendor update</option>
              <option value="Weather forecast">Weather forecast</option>
            </select>
          </div>
          <div>
            <label htmlFor="rep-text" className="block text-[13px] font-medium text-[#111827]">
              What changed
            </label>
            <textarea
              id="rep-text"
              required
              rows={3}
              placeholder='e.g. "Sound vendor cancelled" or "Rain expected on Day 1"'
              value={reportText}
              onChange={(e) => setReportText(e.target.value)}
              className="mt-1 w-full rounded-[6px] border border-[#D1D5DB] p-2.5 text-[13px]"
            />
          </div>
        </form>
      </Modal>

      {/* Confirm Before Applying Modal */}
      <Modal
        open={confirmModalOpen}
        title="Confirm plan update"
        subtitle="Review changes before updating all FestPilot pages. Nothing is sent automatically."
        onClose={() => setConfirmModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setConfirmModalOpen(false)}
              className="min-h-[40px] rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmApply}
              className="min-h-[40px] rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Confirm & update all views
            </button>
          </>
        }
      >
        <div className="space-y-3 text-[13px]">
          <div className="rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-3">
            <div className="font-semibold text-[#111827]">{activeEval.option.title}</div>
            <div className="mt-1 text-[#4B5563] tabular-nums">
              Cost: {activeEval.costImpact} · Timing: {activeEval.timeImpact}
            </div>
          </div>

          <div className="divide-y divide-[#E5E7EB] rounded-[6px] border border-[#E5E7EB]">
            {activeEval.beforeAfter.map((row) => (
              <div key={row.label} className="flex items-center justify-between px-3 py-2">
                <span className="text-[#4B5563]">{row.label}</span>
                <span className="font-medium text-[#111827] tabular-nums">
                  {row.before} → {row.after}
                </span>
              </div>
            ))}
          </div>

          <p className="text-[12px] text-[#4B5563]">
            Draft for <strong>{analysis.messageRecipient}</strong> will remain local until you copy
            and send it.
          </p>
        </div>
      </Modal>

      {/* Ask a Coordinator Modal */}
      <Modal
        open={coordinatorModalOpen}
        title="Ask a coordinator"
        subtitle="Send this escalation note to Fest Head and Safety Lead for human sign-off."
        onClose={() => setCoordinatorModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setCoordinatorModalOpen(false)}
              className="min-h-[40px] rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                setCoordinatorModalOpen(false);
                showToast('Coordinator escalation drafted. Copy to share.', 'amber');
              }}
              className="min-h-[40px] rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Save escalation note
            </button>
          </>
        }
      >
        <textarea
          rows={4}
          aria-label="Coordinator escalation note"
          value={coordinatorNote}
          onChange={(e) => setCoordinatorNote(e.target.value)}
          className="w-full rounded-[6px] border border-[#D1D5DB] p-3 text-[13px]"
        />
      </Modal>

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
              className="min-h-[40px] rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-eq-form"
              className="min-h-[40px] rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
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
              className="mt-1 min-h-[40px] w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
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
                className="mt-1 min-h-[40px] w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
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
                className="mt-1 min-h-[40px] w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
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
                className="mt-1 min-h-[40px] w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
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
                className="mt-1 min-h-[40px] w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
