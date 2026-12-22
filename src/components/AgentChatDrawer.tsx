import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, RotateCcw, Send, X } from 'lucide-react';
import type { ChatAction } from '../agent/chatEngine';
import { useFest } from '../state/FestContext';

const STARTER_PROMPTS = [
  'Sound vendor cancelled',
  'Rain expected on Day 1',
  'Sponsor withdraws ₹2,00,000',
  'Check deadlines and clashes',
  'Check equipment double-bookings',
];

export function AgentChatDrawer() {
  const {
    state,
    chatOpen,
    setChatOpen,
    chatMessages,
    sendChatMessage,
    appendAssistantNote,
    clearChat,
    applyAgentCase,
    resolveScheduleClash,
    undoHistoryEntry,
    showToast,
  } = useFest();
  const navigate = useNavigate();

  const [input, setInput] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatOpen) {
      endRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, chatOpen]);

  if (!chatOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    sendChatMessage(input);
    setInput('');
  };

  const handleAction = (action: ChatAction) => {
    if (action.kind === 'apply-case' && action.caseId) {
      applyAgentCase(action.caseId, action.watchReason || 'Applied from FestPilot AI Chat', {
        vendorName: action.vendorName,
        vendorQuote: action.vendorQuote,
        coverCost: action.coverCost,
      });
      appendAssistantNote(
        `Applied "${action.label}". All views (Budget, Vendors, Campus map, Risks) updated and logged to Change history with Undo.`
      );
    } else if (action.kind === 'reject-case') {
      showToast('Option rejected. Active plan unchanged.', 'amber');
      appendAssistantNote('Rejected. Active plan remains unchanged.');
    } else if (action.kind === 'resolve-clash' && action.slotId) {
      resolveScheduleClash(action.slotId, {
        venueId: 'seminar-a',
        startHour: 16,
        endHour: 17,
      });
      appendAssistantNote('Moved Debate semi-final setup to Seminar Hall A (4:00 PM – 5:00 PM). Day 1 clash cleared.');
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

  return (
    <aside
      aria-label="FestPilot AI Assistant"
      className="fixed bottom-0 right-0 top-0 z-40 flex w-full max-w-[400px] flex-col border-l border-[#E5E7EB] bg-white"
    >
      {/* Header */}
      <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-[#E5E7EB] px-4">
        <div>
          <div className="text-[14px] font-semibold text-[#111827]">FestPilot AI</div>
          <div className="text-[11px] text-[#6B7280]">{state.festDetails.name} · Rule-checked</div>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={clearChat}
            title="Clear chat"
            aria-label="Clear chat"
            className="rounded-[6px] p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setChatOpen(false)}
            aria-label="Close AI assistant"
            className="rounded-[6px] p-1.5 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Quick starter chips */}
      <div className="flex flex-wrap gap-1.5 border-b border-[#E5E7EB] bg-[#F7F8FA] px-4 py-2.5">
        {STARTER_PROMPTS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => sendChatMessage(chip)}
            className="rounded-[6px] border border-[#D1D5DB] bg-white px-2.5 py-1 text-[11px] font-medium text-[#374151] hover:border-[#1F4FD8] hover:text-[#1F4FD8]"
          >
            {chip}
          </button>
        ))}
      </div>

      {/* Message list */}
      <div className="flex-1 space-y-3 overflow-y-auto p-4">
        {chatMessages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[92%] rounded-[6px] border px-3.5 py-2.5 text-[13px] leading-5 ${
                msg.role === 'user'
                  ? 'border-[#1F4FD8] bg-[#1F4FD8] text-white'
                  : 'border-[#E5E7EB] bg-[#F7F8FA] text-[#111827]'
              }`}
            >
              {msg.checkedTools && msg.checkedTools.length > 0 && (
                <div className="mb-1.5 text-[11px] font-medium text-[#6B7280]">
                  Checked: {msg.checkedTools.join(' · ')}
                </div>
              )}

              <p className="whitespace-pre-line tabular-nums">{msg.text}</p>

              {/* Message draft preview when a re-plan case is triggered */}
              {msg.analysis && (
                <div className="mt-2.5 rounded-[6px] border border-[#E5E7EB] bg-white p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#4B5563]">
                      Message draft → {msg.analysis.messageRecipient}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyDraft(msg.analysis!.messageDraft)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#1F4FD8] hover:underline"
                    >
                      <Copy className="h-3 w-3" />
                      <span>Copy</span>
                    </button>
                  </div>
                  <p className="mt-1 text-[12px] leading-4 text-[#374151]">
                    {msg.analysis.messageDraft}
                  </p>
                </div>
              )}

              {/* Action buttons */}
              {msg.actions && msg.actions.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {msg.actions.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => handleAction(act)}
                      className={`h-8 rounded-[6px] px-2.5 text-[12px] font-medium ${
                        act.variant === 'primary'
                          ? 'bg-[#1F4FD8] text-white hover:bg-[#1A42B8]'
                          : 'border border-[#D1D5DB] bg-white text-[#111827] hover:bg-[#F3F4F6]'
                      }`}
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <span className="mt-1 px-0.5 text-[11px] text-[#9CA3AF] tabular-nums">
              {msg.role === 'user' ? state.userName : 'Agent'} · {msg.timestamp}
            </span>
          </div>
        ))}
        <div ref={endRef} />
      </div>

      {/* Input form */}
      <form onSubmit={handleSubmit} className="border-t border-[#E5E7EB] bg-white p-3">
        <div className="flex items-center gap-2">
          <input
            type="text"
            placeholder="Ask AI or report a change..."
            value={input}
            onChange={(e) => setInput(e.target.value)}
            className="h-10 flex-1 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#1F4FD8] focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Send message"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] bg-[#1F4FD8] text-white hover:bg-[#1A42B8]"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </aside>
  );
}
