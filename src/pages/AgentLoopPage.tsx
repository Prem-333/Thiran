import { useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Pencil, RotateCcw, Trash2 } from 'lucide-react';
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

export function AgentLoopPage() {
  const {
    state,
    applyAgentCase,
    undoHistoryEntry,
    addEquipmentBooking,
    deleteEquipmentBooking,
    resolveIncident,
    showToast,
  } = useFest();

  const [selectedCaseId, setSelectedCaseId] = useState<AgentCaseId>('vendor-cancels');
  const [selectedOptionByCase, setSelectedOptionByCase] = useState<Partial<Record<AgentCaseId, string>>>({});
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

  // Live validation of edited values when Edit mode is active
  const stageAmt =
    state.budgetItems.find((b) => b.id === 'stage')?.amounts[state.activePlan] ?? 160000;
  const editValidation =
    selectedCaseId === 'vendor-cancels'
      ? validateOption(
          {
            ...(activeEval.option),
            vendorQuote: editedQuote,
            extraCostFromReserve: Math.max(0, editedQuote - stageAmt),
          },
          state
        )
      : selectedCaseId === 'rain-forecast'
      ? validateOption(
          {
            ...(activeEval.option),
            extraCostFromReserve: editedCoverCost,
          },
          state
        )
      : { passes: true, violations: [] };

  const canAccept = !analysis.alreadyApplied && activeEval.passes && (!isEditingPlan || editValidation.passes);

  // Live Deadline & Incident Alerts (Watch)
  const overdueVendors = state.vendors.filter((v) => v.status === 'Overdue');
  const overdueTasks = state.tasks.filter((t) => t.status === 'Overdue');
  const overdueApprovals = state.approvals.filter((a) => a.status === 'Overdue');
  const withdrawnSponsors = state.sponsors.filter((s) => s.status === 'Withdrawn');
  const openIncidents = state.incidents.filter((i) => i.status === 'Open');

  const watchAlerts = [
    ...withdrawnSponsors.map((s) => ({
      id: `sw-${s.id}`,
      text: `Sponsor withdrew: ${s.name} (${formatINR(s.promised)} shortfall)`,
      targetCase: 'sponsor-withdraws' as AgentCaseId,
    })),
    ...overdueVendors.map((v) => ({
      id: `dv-${v.id}`,
      text: `Vendor quote overdue: ${v.name} (deadline ${v.deadline})`,
      targetCase: 'vendor-cancels' as AgentCaseId,
    })),
    ...overdueTasks.map((t) => ({
      id: `dt-${t.id}`,
      text: `Task overdue: ${t.title} (${t.owner})`,
      targetCase: 'vendor-cancels' as AgentCaseId,
    })),
    ...overdueApprovals.map((a) => ({
      id: `da-${a.id}`,
      text: `Approval overdue: ${a.title} (${a.amountOrType})`,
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
      showToast(
        'No automatic plan matched — pick one of the 3 active cases below.',
        'amber'
      );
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

  return (
    <AppShell
      title="Re-plan & Watch"
      headerRight={
        <div className="flex items-center gap-3">
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <StatusBadge
            label={`${watchAlerts.length + openIncidents.length} watch alert${watchAlerts.length + openIncidents.length === 1 ? '' : 's'}`}
            tone={watchAlerts.length + openIncidents.length > 0 ? 'red' : 'green'}
          />
          {eqConflicts > 0 && <StatusBadge label="Equipment clash" tone="red" />}
        </div>
      }
    >
      <div className="space-y-4">
        {/* Deadline Alerts & Live Volunteer Incident Strip */}
        {(watchAlerts.length > 0 || openIncidents.length > 0) && (
          <section className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-[#B91C1C]">
              <AlertCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>
                Watch: {watchAlerts.length + openIncidents.length} active alerts detected
              </span>
            </div>
            <ul className="mt-2 space-y-1.5 text-[12px] text-[#7F1D1D]">
              {openIncidents.map((inc) => (
                <li key={inc.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    • <strong>Mobile incident ({inc.reportedAt}):</strong> {inc.category} at{' '}
                    {inc.venue} — {inc.note} ({inc.reporter})
                  </span>
                  <button
                    type="button"
                    onClick={() => resolveIncident(inc.id)}
                    className="font-medium text-[#B91C1C] underline hover:no-underline"
                  >
                    Mark resolved
                  </button>
                </li>
              ))}
              {watchAlerts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>• {a.text}</span>
                  <button
                    type="button"
                    onClick={() => handleSelectCase(a.targetCase)}
                    className="font-medium text-[#B91C1C] underline hover:no-underline"
                  >
                    Check & re-plan
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Step 1: Watch — Report or Pick Change */}
        <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
          <h2 className="text-[14px] font-semibold text-[#111827]">1. Watch — Report a change</h2>
          <p className="mt-0.5 text-[12px] text-[#6B7280]">
            Report a disruption or pick a case to run Check → Re-plan → Ask → Update against live
            fest data.
          </p>

          <form onSubmit={handleReportSubmit} className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              placeholder='Report change (e.g. "rain expected", "vendor cancelled", "sponsor withdrew")...'
              value={reportText}
              onChange={(e) => setReportText(e.target.value)}
              className="h-9 min-w-[240px] flex-1 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#1F4FD8] focus:outline-none"
            />
            <button
              type="submit"
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Run Watch
            </button>
          </form>

          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {CASE_PRESETS.map((c) => {
              const active = c.id === selectedCaseId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => handleSelectCase(c.id)}
                  className={`rounded-[6px] border px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'border-[#1F4FD8] bg-[#EEF2FF]'
                      : 'border-[#D1D5DB] bg-white hover:bg-[#F7F8FA]'
                  }`}
                >
                  <div
                    className={`text-[13px] font-semibold ${
                      active ? 'text-[#1F4FD8]' : 'text-[#111827]'
                    }`}
                  >
                    {c.label}
                  </div>
                  <div className="mt-0.5 text-[12px] text-[#6B7280]">{c.shortTrigger}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Step 2 & 3: Check & Re-plan */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Step 2: Check (Live State) */}
          <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4 xl:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[#111827]">
                2. Check — Everything affected
              </h2>
              {analysis.alreadyApplied && <StatusBadge label="Applied" tone="green" />}
            </div>
            <dl className="mt-3 divide-y divide-[#E5E7EB] text-[13px]">
              {(
                [
                  ['Money', analysis.affected.money],
                  ['Venues', analysis.affected.venues],
                  ['Vendors', analysis.affected.vendors],
                  ['Volunteers', analysis.affected.volunteers],
                  ['Timings', analysis.affected.timings],
                ] as const
              ).map(([label, text]) => (
                <div key={label} className="py-2.5">
                  <dt className="text-[12px] font-medium text-[#6B7280]">{label}</dt>
                  <dd className="mt-0.5 text-[#111827] tabular-nums">{text}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Step 3: Re-plan with Hard Rules & Retry Trace */}
          <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4 xl:col-span-7">
            <h2 className="text-[14px] font-semibold text-[#111827]">
              3. Re-plan — Rule-checked options & trade-offs
            </h2>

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
                To: {analysis.messageRecipient}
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

          {/* Live Rule-Checked Edit Form */}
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
                className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-3.5 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
              >
                Copy message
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
