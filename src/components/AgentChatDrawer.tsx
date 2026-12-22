import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  MessageSquare,
  Minus,
  Pencil,
  RotateCcw,
  Send,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  modifyPendingPlanFromText,
  type AgentChatMessage,
  type ChatAction,
} from '../agent/chatEngine';
import {
  buildCustomBudgetPlan,
  findVenueByRef,
  validatePlan,
  type AgentPlan,
} from '../agent/planner';
import { useFest } from '../state/FestContext';

const STARTER_PROMPTS = [
  'Create a ₹6,50,000 budget plan',
  'Cut Artists by ₹40,000 and add to Marketing',
  'Sound vendor cancelled',
  'Rain expected on Day 1',
  'Add Drone Show on Day 2 at 6 PM in Auditorium',
  'Check deadlines and clashes',
];

export function AgentChatDrawer() {
  const {
    state,
    chatOpen,
    setChatOpen,
    chatMessages,
    chatLoading,
    pendingPlan,
    setPendingPlan,
    geminiApiKey,
    setGeminiApiKey,
    executeAgentPlan,
    sendChatMessage,
    appendAssistantNote,
    clearChat,
    resolveScheduleClash,
    undoHistoryEntry,
    showToast,
  } = useFest();
  const navigate = useNavigate();

  const [input, setInput] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [apiKeyDraft, setApiKeyDraft] = useState(geminiApiKey);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editPrimary, setEditPrimary] = useState<string>('');
  const [editSecondary, setEditSecondary] = useState<string>('');
  const [editedPlans, setEditedPlans] = useState<Record<string, AgentPlan>>({});
  const endRef = useRef<HTMLDivElement>(null);

  const watchAlertCount =
    state.vendors.filter((v) => v.status === 'Overdue').length +
    state.tasks.filter((t) => t.status === 'Overdue').length +
    state.approvals.filter((a) => a.status === 'Overdue').length +
    state.incidents.filter((i) => i.status === 'Open').length +
    state.sponsors.filter((s) => s.status === 'Withdrawn').length;

  useEffect(() => {
    setApiKeyDraft(geminiApiKey);
  }, [geminiApiKey]);

  useEffect(() => {
    if (chatOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, chatOpen, chatLoading]);

  useEffect(() => {
    if (!chatOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (settingsOpen) {
          setSettingsOpen(false);
        } else {
          setChatOpen(false);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [chatOpen, setChatOpen, settingsOpen]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || chatLoading) return;
    const nextPrompt = input;
    setInput('');
    void sendChatMessage(nextPrompt);
  };

  const buildEditedPlan = (
    basePlan: AgentPlan,
    primaryStr: string,
    secondaryStr: string
  ): AgentPlan | null => {
    if (!basePlan.editableField) return null;
    const num = Number(primaryStr);
    if (!Number.isFinite(num) || num <= 0) return null;

    let candidate: AgentPlan | null = null;
    const kind = basePlan.editableField.kind;

    if (kind === 'total_budget') {
      candidate = buildCustomBudgetPlan(num, state);
    } else if (kind === 'vendor_quote') {
      candidate = modifyPendingPlanFromText(basePlan, `quote ${num}`, state)?.plan ?? null;
    } else if (kind === 'cover_cost') {
      candidate = modifyPendingPlanFromText(basePlan, `cover ${num}`, state)?.plan ?? null;
    } else if (kind === 'category_amount') {
      candidate =
        modifyPendingPlanFromText(
          basePlan,
          `set ${basePlan.editableField.label} to ${num}`,
          state
        )?.plan ?? null;
    } else if (kind === 'slot_hours') {
      const sec = Number(secondaryStr);
      if (Number.isFinite(sec) && sec > num) {
        candidate =
          modifyPendingPlanFromText(basePlan, `start ${num} end ${sec}`, state)?.plan ?? null;
      }
    }

    if (!candidate) return null;
    const checked = validatePlan(candidate, state);
    return {
      ...candidate,
      passes: checked.passes,
      violations: checked.violations,
    };
  };

  const startEditingPlan = (msg: AgentChatMessage, plan: AgentPlan) => {
    setEditingMsgId(msg.id);
    setEditPrimary(String(plan.editableField?.value ?? ''));
    setEditSecondary(
      plan.editableField?.secondaryValue !== undefined
        ? String(plan.editableField.secondaryValue)
        : ''
    );
  };

  const saveInlineEdit = (msg: AgentChatMessage, basePlan: AgentPlan) => {
    const updated = buildEditedPlan(basePlan, editPrimary, editSecondary);
    if (!updated) {
      showToast('Enter a valid positive number to update the plan.', 'amber');
      return;
    }
    setEditedPlans((prev) => ({ ...prev, [msg.id]: updated }));
    setPendingPlan(updated);
    setEditingMsgId(null);
    if (updated.passes) {
      showToast('Plan updated and passes all FestPilot hard rules.', 'green');
    } else {
      showToast('Updated plan violates a hard rule and cannot be applied.', 'red');
    }
  };

  const handleAction = (msg: AgentChatMessage, action: ChatAction) => {
    const activePlan = editedPlans[msg.id] ?? action.plan ?? msg.plan;

    if (action.kind === 'execute-plan' && activePlan) {
      const check = validatePlan(activePlan, state);
      if (!check.passes) {
        showToast(
          check.violations[0]?.detail || 'Blocked by FestPilot hard rule.',
          'red'
        );
        return;
      }
      const res = executeAgentPlan({
        ...activePlan,
        passes: check.passes,
        violations: check.violations,
      });
      if (!res.ok) {
        showToast(res.error || 'Blocked by FestPilot hard rule.', 'red');
        return;
      }
      setEditingMsgId(null);
      appendAssistantNote(
        `Applied "${activePlan.title}". All fest views are updated and logged to Change history with Undo.`
      );
    } else if (action.kind === 'reject-plan') {
      setPendingPlan(null);
      setEditingMsgId(null);
      showToast('Draft plan discarded. Active plan unchanged.', 'amber');
      appendAssistantNote('Discarded draft plan. Active fest plan remains unchanged.');
    } else if (action.kind === 'resolve-clash' && action.slotId) {
      const clashSlot = state.scheduleSlots.find((s) => s.id === action.slotId);
      const fallbackVenue =
        findVenueByRef(state.mapVenues, 'seminar') ||
        state.mapVenues.find((v) => v.id !== clashSlot?.venueId);
      const targetVenueId = fallbackVenue?.id ?? 'seminar-a';
      const targetVenueName = fallbackVenue?.name ?? 'Seminar Hall A';
      resolveScheduleClash(action.slotId, {
        venueId: targetVenueId,
        startHour: 16,
        endHour: 17,
      });
      appendAssistantNote(
        `Moved conflicting slot to ${targetVenueName} (4:00 PM - 5:00 PM). Schedule clash cleared.`
      );
    } else if (action.kind === 'undo-latest' && action.entryId) {
      undoHistoryEntry(action.entryId);
      appendAssistantNote('Undid the latest change and restored the previous fest state.');
    } else if (action.kind === 'navigate' && action.to) {
      navigate(action.to);
    }
  };

  const handleCopyDraft = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast('Message draft copied.', 'green');
    } catch {
      showToast('Draft ready to copy.', 'neutral');
    }
  };

  const handleSaveApiKey = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = apiKeyDraft.trim();
    setGeminiApiKey(cleaned);
    setSettingsOpen(false);
    showToast(
      cleaned
        ? 'Gemini API key saved locally. Plans remain rule-checked.'
        : 'Switched to Built-in Rule Engine.',
      'green'
    );
  };

  // Closed: floating bottom-right launcher button
  if (!chatOpen) {
    return (
      <div className="fixed bottom-4 right-4 z-40 sm:bottom-5 sm:right-5">
        <button
          type="button"
          onClick={() => setChatOpen(true)}
          aria-label="Open FestPilot AI chat"
          className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border border-[#1A42B8] bg-[#1F4FD8] px-4 py-2.5 text-[14px] font-medium text-white shadow-md transition-colors hover:bg-[#1A42B8] focus:outline-none focus:ring-2 focus:ring-[#1F4FD8] focus:ring-offset-2"
        >
          <MessageSquare className="h-4 w-4 shrink-0" strokeWidth={2} />
          <span>Ask AI</span>
          {watchAlertCount > 0 && (
            <span className="rounded-[4px] bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#B91C1C] tabular-nums">
              {watchAlertCount}
            </span>
          )}
        </button>
      </div>
    );
  }

  // Open: floating bottom-right chat window
  return (
    <aside
      aria-label="FestPilot AI Assistant"
      role="dialog"
      className="fixed bottom-3 left-3 right-3 z-50 flex h-[600px] max-h-[calc(100vh-72px)] flex-col overflow-hidden rounded-[6px] border border-[#D1D5DB] bg-white shadow-lg sm:bottom-5 sm:left-auto sm:right-5 sm:w-[440px]"
    >
      {/* Header */}
      <div className="flex h-[54px] shrink-0 items-center justify-between border-b border-[#E5E7EB] bg-white px-4">
        <div className="min-w-0">
          <div className="text-[14px] font-semibold text-[#111827]">FestPilot AI Planner</div>
          <div className="truncate text-[11px] text-[#4B5563]">
            {state.festDetails.name} ·{' '}
            {geminiApiKey ? 'Gemini + Hard Rules' : 'Built-in Rule Engine'}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSettingsOpen((prev) => !prev)}
            title="AI model settings"
            aria-label="AI model settings"
            className={`flex h-9 w-9 items-center justify-center rounded-[6px] border text-[#4B5563] transition-colors ${
              settingsOpen
                ? 'border-[#1F4FD8] bg-[#EFF6FF] text-[#1F4FD8]'
                : 'border-transparent hover:bg-[#F3F4F6] hover:text-[#111827]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setEditedPlans({});
              setEditingMsgId(null);
              clearChat();
            }}
            title="Reset chat"
            aria-label="Reset chat"
            className="flex h-9 w-9 items-center justify-center rounded-[6px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setChatOpen(false)}
            title="Minimize chat"
            aria-label="Minimize AI chat"
            className="flex h-9 w-9 items-center justify-center rounded-[6px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <Minus className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setChatOpen(false)}
            title="Close chat"
            aria-label="Close AI assistant"
            className="flex h-9 w-9 items-center justify-center rounded-[6px] text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Model / Gemini Settings Panel */}
      {settingsOpen && (
        <form
          onSubmit={handleSaveApiKey}
          className="border-b border-[#E5E7EB] bg-[#F7F8FA] p-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[12px] font-semibold text-[#111827]">
              <KeyRound className="h-3.5 w-3.5 text-[#1F4FD8]" />
              <span>AI Engine Configuration</span>
            </div>
            <span className="rounded-[4px] border border-[#E5E7EB] bg-white px-1.5 py-0.5 text-[11px] font-medium text-[#374151]">
              {geminiApiKey ? 'Gemini Active' : 'Offline Mode'}
            </span>
          </div>
          <p className="mt-1 text-[11px] leading-4 text-[#4B5563]">
            Built-in planner runs offline with deterministic rule checks. Optionally add a Google
            Gemini API key (stored only in this browser) for open-ended reasoning. Every plan is
            verified against FestPilot hard rules before applying.
          </p>
          <div className="mt-2.5 flex items-center gap-2">
            <input
              type="password"
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
              placeholder="Paste Gemini API key (optional)"
              aria-label="Gemini API key"
              className="min-h-[36px] flex-1 rounded-[6px] border border-[#D1D5DB] bg-white px-2.5 text-[12px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#1F4FD8] focus:outline-none"
            />
            <button
              type="submit"
              className="min-h-[36px] rounded-[6px] bg-[#1F4FD8] px-3 text-[12px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Save
            </button>
            {geminiApiKey && (
              <button
                type="button"
                onClick={() => {
                  setApiKeyDraft('');
                  setGeminiApiKey('');
                  showToast('Cleared Gemini key. Using Built-in Rule Engine.', 'neutral');
                }}
                className="min-h-[36px] rounded-[6px] border border-[#D1D5DB] bg-white px-2.5 text-[12px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
              >
                Clear
              </button>
            )}
          </div>
        </form>
      )}

      {/* Quick starter chips */}
      <div className="flex max-h-[82px] flex-wrap gap-1.5 overflow-y-auto border-b border-[#E5E7EB] bg-[#F7F8FA] px-3 py-2">
        {STARTER_PROMPTS.map((chip) => (
          <button
            key={chip}
            type="button"
            disabled={chatLoading}
            onClick={() => void sendChatMessage(chip)}
            className="rounded-[6px] border border-[#D1D5DB] bg-white px-2.5 py-1 text-[11px] font-medium text-[#374151] hover:border-[#1F4FD8] hover:text-[#1F4FD8] disabled:opacity-50"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Active pending plan banner */}
      {pendingPlan && (
        <div className="flex items-center justify-between gap-2 border-b border-[#BFDBFE] bg-[#EFF6FF] px-3.5 py-1.5 text-[11px] text-[#1E3A8A]">
          <div className="min-w-0 truncate">
            <span className="font-semibold">Draft active:</span> {pendingPlan.title} · Say
            &ldquo;apply&rdquo; or request a change
          </div>
          <button
            type="button"
            onClick={() => setPendingPlan(null)}
            aria-label="Clear draft context"
            className="shrink-0 rounded-[4px] px-1.5 py-0.5 font-medium text-[#1F4FD8] hover:bg-white"
          >
            Clear
          </button>
        </div>
      )}

      {/* Message list */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3.5">
        {chatMessages.map((msg) => {
          const displayedPlan = editedPlans[msg.id] ?? msg.plan;
          const isEditingThis = editingMsgId === msg.id && Boolean(displayedPlan?.editableField);
          const liveEditedPreview =
            isEditingThis && displayedPlan
              ? buildEditedPlan(displayedPlan, editPrimary, editSecondary)
              : null;

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[95%] rounded-[6px] border px-3 py-2 text-[13px] leading-5 ${
                  msg.role === 'user'
                    ? 'border-[#1F4FD8] bg-[#1F4FD8] text-white'
                    : 'border-[#E5E7EB] bg-[#F7F8FA] text-[#111827]'
                }`}
              >
                {msg.checkedTools && msg.checkedTools.length > 0 && (
                  <div className="mb-1 text-[11px] font-medium text-[#4B5563]">
                    Checked: {msg.checkedTools.join(' · ')}
                  </div>
                )}

                <p className="whitespace-pre-line tabular-nums">{msg.text}</p>

                {/* Proposed Plan Card */}
                {displayedPlan && (
                  <div className="mt-2.5 rounded-[6px] border border-[#E5E7EB] bg-white p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[#111827]">
                        {displayedPlan.title}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 text-[11px] font-semibold ${
                          displayedPlan.passes
                            ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#15803D]'
                            : 'border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]'
                        }`}
                      >
                        {displayedPlan.passes ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <AlertCircle className="h-3 w-3" />
                        )}
                        <span>
                          {displayedPlan.passes
                            ? 'Pass: All rules'
                            : `Fail: ${displayedPlan.violations.length} rule(s)`}
                        </span>
                      </span>
                    </div>

                    {displayedPlan.why && (
                      <p className="mt-1 text-[12px] leading-4 text-[#4B5563]">
                        {displayedPlan.why}
                      </p>
                    )}

                    {/* Before / After diff table */}
                    {displayedPlan.beforeAfter.length > 0 && (
                      <div className="mt-2 overflow-x-auto rounded-[6px] border border-[#E5E7EB]">
                        <table className="w-full border-collapse text-left text-[11px] tabular-nums">
                          <thead>
                            <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[#4B5563]">
                              <th className="px-2 py-1 font-medium">Item</th>
                              <th className="px-2 py-1 font-medium">Before</th>
                              <th className="px-2 py-1 font-medium">After</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E5E7EB]">
                            {displayedPlan.beforeAfter.map((row, idx) => (
                              <tr key={`${row.label}-${idx}`}>
                                <td className="px-2 py-1 font-medium text-[#111827]">
                                  {row.label}
                                </td>
                                <td className="px-2 py-1 text-[#4B5563]">{row.before}</td>
                                <td
                                  className={`px-2 py-1 font-medium ${
                                    row.tone === 'red'
                                      ? 'text-[#B91C1C]'
                                      : row.tone === 'amber'
                                        ? 'text-[#B45309]'
                                        : row.tone === 'green'
                                          ? 'text-[#15803D]'
                                          : 'text-[#111827]'
                                  }`}
                                >
                                  {row.after}
                                  {row.change && (
                                    <span className="ml-1 font-normal text-[#6B7280]">
                                      ({row.change})
                                    </span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Rule violation explanations */}
                    {!displayedPlan.passes && displayedPlan.violations.length > 0 && (
                      <div className="mt-2 space-y-1 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-2 text-[11px] text-[#991B1B]">
                        {displayedPlan.violations.map((v, idx) => (
                          <div key={`${v.rule}-${idx}`}>
                            <span className="font-semibold">{v.rule}:</span> {v.detail}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Inline numeric editor */}
                    {isEditingThis && displayedPlan.editableField && (
                      <div className="mt-2 rounded-[6px] border border-[#BFDBFE] bg-[#F8FAFC] p-2">
                        <div className="text-[11px] font-semibold text-[#111827]">
                          Edit {displayedPlan.editableField.label}
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2">
                          <input
                            type="number"
                            value={editPrimary}
                            onChange={(e) => setEditPrimary(e.target.value)}
                            aria-label={displayedPlan.editableField.label}
                            className="min-h-[36px] w-32 rounded-[6px] border border-[#D1D5DB] bg-white px-2 text-[12px] text-[#111827] tabular-nums focus:border-[#1F4FD8] focus:outline-none"
                          />
                          {displayedPlan.editableField.secondaryValue !== undefined && (
                            <input
                              type="number"
                              value={editSecondary}
                              onChange={(e) => setEditSecondary(e.target.value)}
                              aria-label="End hour"
                              className="min-h-[36px] w-24 rounded-[6px] border border-[#D1D5DB] bg-white px-2 text-[12px] text-[#111827] tabular-nums focus:border-[#1F4FD8] focus:outline-none"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => saveInlineEdit(msg, displayedPlan)}
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-[6px] bg-[#1F4FD8] px-2.5 text-[11px] font-medium text-white hover:bg-[#1A42B8]"
                          >
                            <Check className="h-3 w-3" />
                            <span>Save edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingMsgId(null)}
                            className="min-h-[36px] rounded-[6px] border border-[#D1D5DB] bg-white px-2.5 text-[11px] font-medium text-[#374151] hover:bg-[#F3F4F6]"
                          >
                            Cancel
                          </button>
                        </div>
                        {liveEditedPreview && (
                          <div
                            className={`mt-1.5 text-[11px] font-medium ${
                              liveEditedPreview.passes ? 'text-[#15803D]' : 'text-[#B91C1C]'
                            }`}
                          >
                            {liveEditedPreview.passes
                              ? 'Live check: Passes all FestPilot hard rules.'
                              : `Live check: Fail - ${liveEditedPreview.violations[0]?.detail}`}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Message Draft Preview */}
                    {displayedPlan.messageDraft && (
                      <div className="mt-2 rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#4B5563]">
                            Draft message ({displayedPlan.messageRecipient ?? 'Team'})
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyDraft(displayedPlan.messageDraft!)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1F4FD8] hover:underline"
                          >
                            <Copy className="h-3 w-3" />
                            <span>Copy</span>
                          </button>
                        </div>
                        <p className="mt-1 text-[12px] leading-4 text-[#374151]">
                          {displayedPlan.messageDraft}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* Action buttons */}
                {(msg.actions && msg.actions.length > 0) || displayedPlan?.editableField ? (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.actions?.map((act) => {
                      const effectivePlan = editedPlans[msg.id] ?? act.plan ?? msg.plan;
                      const isExecuteBlocked =
                        act.kind === 'execute-plan' && Boolean(effectivePlan && !effectivePlan.passes);

                      return (
                        <button
                          key={act.id}
                          type="button"
                          disabled={isExecuteBlocked || chatLoading}
                          title={
                            isExecuteBlocked
                              ? effectivePlan?.violations[0]?.detail || 'Blocked by hard rule'
                              : undefined
                          }
                          onClick={() => handleAction(msg, act)}
                          className={`min-h-[36px] rounded-[6px] px-2.5 text-[12px] font-medium transition-colors ${
                            isExecuteBlocked
                              ? 'cursor-not-allowed border border-[#E5E7EB] bg-[#F3F4F6] text-[#9CA3AF]'
                              : act.variant === 'primary'
                                ? 'bg-[#1F4FD8] text-white hover:bg-[#1A42B8]'
                                : act.variant === 'danger'
                                  ? 'border border-[#FECACA] bg-white text-[#B91C1C] hover:bg-[#FEF2F2]'
                                  : 'border border-[#D1D5DB] bg-white text-[#111827] hover:bg-[#F3F4F6]'
                          }`}
                        >
                          {act.label}
                        </button>
                      );
                    })}

                    {displayedPlan?.editableField && !isEditingThis && (
                      <button
                        type="button"
                        onClick={() => startEditingPlan(msg, displayedPlan)}
                        className="inline-flex min-h-[36px] items-center gap-1 rounded-[6px] border border-[#D1D5DB] bg-white px-2.5 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                      >
                        <Pencil className="h-3 w-3" />
                        <span>Edit</span>
                      </button>
                    )}
                  </div>
                ) : null}
              </div>
              <span className="mt-1 px-0.5 text-[11px] text-[#6B7280] tabular-nums">
                {msg.role === 'user' ? state.userName : 'Agent'} · {msg.timestamp}
              </span>
            </div>
          );
        })}

        {chatLoading && (
          <div className="flex flex-col items-start">
            <div className="rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] px-3 py-2 text-[12px] text-[#4B5563]">
              Checking fest state and validating hard rules...
            </div>
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Input form */}
      <form onSubmit={handleSubmit} className="border-t border-[#E5E7EB] bg-white p-3">
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Ask AI, make a budget plan, or modify any module..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={chatLoading}
            className="min-h-[44px] flex-1 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#1F4FD8] focus:outline-none disabled:bg-[#F7F8FA] sm:min-h-[40px]"
          />
          <button
            type="submit"
            disabled={chatLoading || !input.trim()}
            aria-label="Send message"
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[6px] bg-[#1F4FD8] text-white hover:bg-[#1A42B8] disabled:bg-[#9CA3AF] sm:h-[40px] sm:w-[40px]"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
