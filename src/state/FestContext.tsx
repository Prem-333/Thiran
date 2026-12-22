import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { INITIAL_STATE, WHAT_IF_SCENARIOS } from '../data/seed';
import type {
  ApprovalItem,
  BlueprintVenue,
  BudgetLineItem,
  BudgetPlanId,
  EquipmentBooking,
  FestDetails,
  FestState,
  IncidentReport,
  PriorityItem,
  RiskItem,
  RiskStatus,
  ScheduleSlot,
  TaskItem,
  VendorItem,
  VendorStatus,
  VenueStatus,
  VolunteerShift,
} from '../types/fest';
import type { AgentCaseId } from '../agent/scenarios';
import {
  askGeminiAgent,
  processAgentPrompt,
  type AgentChatMessage,
} from '../agent/chatEngine';
import type { AgentPlan } from '../agent/planner';
import { applyDisruptionToState, applyPlanToState } from '../agent/executor';

const STORAGE_KEY = 'festpilot_state_v1';
const GEMINI_KEY_STORAGE = 'festpilot_gemini_key';

interface FestContextValue {
  state: FestState;
  toast: { message: string; tone: 'green' | 'amber' | 'red' | 'neutral' } | null;
  showToast: (message: string, tone?: 'green' | 'amber' | 'red' | 'neutral') => void;
  dismissToast: () => void;

  // Auth
  signIn: (email: string) => void;
  signOut: () => void;

  // Setup
  updateFestDetails: (details: Partial<FestDetails>) => void;
  saveSetupDraft: () => void;
  setBlueprintFile: (name: string | null, url: string | null) => void;
  addSetupVenue: (venue: Omit<BlueprintVenue, 'id'>) => void;
  updateSetupVenue: (id: string, patch: Partial<BlueprintVenue>) => void;
  deleteSetupVenue: (id: string) => void;
  loadSampleSetupVenues: () => void;
  reorderPriorities: (items: PriorityItem[]) => void;

  // Dashboard
  addTask: (task: Omit<TaskItem, 'id'>) => void;
  updateTask: (id: string, patch: Partial<Omit<TaskItem, 'id'>>) => void;
  toggleTaskDone: (id: string) => void;
  deleteTask: (id: string) => void;
  restoreTask: (task: TaskItem) => void;
  approveItem: (id: string) => void;
  updateApprovalStatus: (id: string, status: ApprovalItem['status']) => void;

  // Budget
  setActivePlan: (plan: BudgetPlanId) => void;
  addBudgetItem: (item: Omit<BudgetLineItem, 'id'>) => void;
  updateBudgetPaid: (id: string, paid: number) => void;

  // Campus map
  updateMapVenueStatus: (id: string, status: VenueStatus, problemNote?: string) => void;

  // Schedule
  addScheduleSlot: (slot: Omit<ScheduleSlot, 'id'>) => void;
  resolveScheduleClash: (slotId: string, resolution: { venueId?: string; startHour: number; endHour: number }) => void;

  // Vendors
  addVendor: (vendor: Omit<VendorItem, 'id'>) => void;
  updateVendorDraft: (id: string, draftSubject: string, draftBody: string) => void;
  sendVendorRequest: (id: string) => void;
  updateVendorStatus: (id: string, status: VendorStatus) => void;

  // Volunteers
  addShift: (shift: Omit<VolunteerShift, 'id' | 'assignedVolunteers'>) => void;
  assignSpareToShift: (spareId: string, shiftId: string) => { ok: boolean; error?: string };

  // Risks
  addRisk: (risk: Omit<RiskItem, 'id'>) => void;
  updateRiskStatus: (id: string, status: RiskStatus) => void;

  // What if
  setActiveScenario: (scenarioId: string) => void;
  acceptWhatIf: () => void;
  rejectWhatIf: () => void;
  resetWhatIf: () => void;

  // Volunteer mobile
  markCannotAttend: (shiftId: string, reason: string) => void;
  reinstateVolunteerShift: (shiftId: string) => void;

  // Agent loop & history & equipment & sponsors & incidents
  applyAgentCase: (
    caseId: AgentCaseId,
    whyNote: string,
    overrides?: { vendorName?: string; vendorQuote?: number; coverCost?: number }
  ) => void;
  undoHistoryEntry: (entryId: string) => void;
  addEquipmentBooking: (booking: Omit<EquipmentBooking, 'id'>) => void;
  deleteEquipmentBooking: (id: string) => void;
  updateSponsorReceived: (id: string, received: number) => void;
  markSponsorWithdrawn: (id: string) => void;
  reportIncident: (incident: Omit<IncidentReport, 'id' | 'reportedAt' | 'status'>) => void;
  resolveIncident: (id: string) => void;

  // Global AI Chat Drawer
  chatOpen: boolean;
  setChatOpen: (open: boolean) => void;
  chatMessages: AgentChatMessage[];
  chatLoading: boolean;
  pendingPlan: AgentPlan | null;
  setPendingPlan: (plan: AgentPlan | null) => void;
  geminiApiKey: string;
  setGeminiApiKey: (key: string) => void;
  executeAgentPlan: (plan: AgentPlan) => { ok: boolean; error?: string };
  sendChatMessage: (prompt: string) => Promise<void>;
  appendAssistantNote: (text: string) => void;
  clearChat: () => void;

  // Reset
  resetAllData: () => void;
}

const FestContext = createContext<FestContextValue | null>(null);

function loadState(): FestState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return INITIAL_STATE;
    const parsed = JSON.parse(raw) as Partial<FestState>;
    return { ...INITIAL_STATE, ...parsed };
  } catch {
    return INITIAL_STATE;
  }
}

export function FestProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<FestState>(loadState);
  const [toast, setToast] = useState<{ message: string; tone: 'green' | 'amber' | 'red' | 'neutral' } | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<AgentPlan | null>(null);
  const [geminiApiKey, setGeminiApiKeyState] = useState(() => {
    try {
      return localStorage.getItem(GEMINI_KEY_STORAGE) || '';
    } catch {
      return '';
    }
  });
  const [chatMessages, setChatMessages] = useState<AgentChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      timestamp: '9:48 AM',
      checkedTools: ['Live fest state'],
      text: 'FestPilot AI is ready. Ask me to build a plan ("Make a budget plan for 6,50,000"), modify any item ("Schedule Quiz on Day 2 at Auditorium 2 PM to 4 PM"), or handle disruptions ("Sound vendor cancelled").',
    },
  ]);

  const setGeminiApiKey = (key: string) => {
    const clean = key.trim();
    setGeminiApiKeyState(clean);
    try {
      if (clean) localStorage.setItem(GEMINI_KEY_STORAGE, clean);
      else localStorage.removeItem(GEMINI_KEY_STORAGE);
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    try {
      const toStore = { ...state, blueprintImageUrl: state.blueprintImageUrl?.startsWith('blob:') ? null : state.blueprintImageUrl };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (message: string, tone: 'green' | 'amber' | 'red' | 'neutral' = 'green') => {
    setToast({ message, tone });
  };

  const dismissToast = () => setToast(null);

  const nowTimeLabel = () =>
    new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  const value: FestContextValue = {
    state,
    toast,
    showToast,
    dismissToast,

    signIn: (email) =>
      setState((prev) => ({
        ...prev,
        isAuthenticated: true,
        userEmail: email.trim() || prev.userEmail,
      })),

    signOut: () =>
      setState((prev) => ({
        ...prev,
        isAuthenticated: false,
      })),

    updateFestDetails: (details) =>
      setState((prev) => ({
        ...prev,
        festDetails: { ...prev.festDetails, ...details },
        setupDraftSavedAt: nowTimeLabel(),
      })),

    saveSetupDraft: () => {
      setState((prev) => ({ ...prev, setupDraftSavedAt: nowTimeLabel() }));
      showToast('Draft saved.', 'green');
    },

    setBlueprintFile: (name, url) =>
      setState((prev) => ({
        ...prev,
        blueprintFileName: name,
        blueprintImageUrl: url,
        setupDraftSavedAt: nowTimeLabel(),
      })),

    addSetupVenue: (venue) =>
      setState((prev) => ({
        ...prev,
        setupVenues: [...prev.setupVenues, { ...venue, id: `bv-${Date.now()}` }],
        setupDraftSavedAt: nowTimeLabel(),
      })),

    updateSetupVenue: (id, patch) =>
      setState((prev) => ({
        ...prev,
        setupVenues: prev.setupVenues.map((v) => (v.id === id ? { ...v, ...patch } : v)),
        setupDraftSavedAt: nowTimeLabel(),
      })),

    deleteSetupVenue: (id) =>
      setState((prev) => ({
        ...prev,
        setupVenues: prev.setupVenues.filter((v) => v.id !== id),
      })),

    loadSampleSetupVenues: () =>
      setState((prev) => ({
        ...prev,
        blueprintFileName: prev.blueprintFileName || 'campus-map-v2.pdf',
        setupVenues: [
          { id: 'bv-1', name: 'Main Ground', type: 'Outdoor', capacity: 2000, exits: 4, powerPoints: 6, x: 8, y: 12, w: 38, h: 36 },
          { id: 'bv-2', name: 'Auditorium', type: 'Indoor', capacity: 600, exits: 3, powerPoints: 4, x: 54, y: 12, w: 36, h: 32 },
          { id: 'bv-3', name: 'Seminar Hall A', type: 'Indoor', capacity: 180, exits: 2, powerPoints: 2, x: 35, y: 52, w: 24, h: 18 },
          { id: 'bv-4', name: 'Food Court Lawn', type: 'Outdoor', capacity: 500, exits: 3, powerPoints: 4, x: 8, y: 60, w: 24, h: 28 },
          { id: 'bv-5', name: 'Amphitheatre', type: 'Outdoor', capacity: 350, exits: 2, powerPoints: 2, x: 64, y: 56, w: 26, h: 30 },
        ],
      })),

    reorderPriorities: (items) =>
      setState((prev) => ({
        ...prev,
        priorities: items,
      })),

    addTask: (task) => {
      setState((prev) => ({
        ...prev,
        tasks: [{ ...task, id: `t-${Date.now()}` }, ...prev.tasks],
      }));
      showToast('Task added.', 'green');
    },

    updateTask: (id, patch) => {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }));
      showToast('Task updated.', 'green');
    },

    toggleTaskDone: (id) =>
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === id ? { ...t, status: t.status === 'Done' ? 'In progress' : 'Done' } : t
        ),
      })),

    deleteTask: (id) => {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== id),
      }));
      showToast('Task deleted.', 'neutral');
    },

    restoreTask: (task) => {
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.some((t) => t.id === task.id) ? prev.tasks : [task, ...prev.tasks],
      }));
      showToast('Task restored.', 'green');
    },

    approveItem: (id) => {
      setState((prev) => ({
        ...prev,
        approvals: prev.approvals.map((a) => (a.id === id ? { ...a, status: 'Approved' } : a)),
      }));
      showToast('Approval confirmed.', 'green');
    },

    updateApprovalStatus: (id, status) => {
      setState((prev) => ({
        ...prev,
        approvals: prev.approvals.map((a) => (a.id === id ? { ...a, status } : a)),
      }));
      showToast(
        status === 'Approved' ? 'Approval confirmed.' : `Approval moved to ${status}.`,
        status === 'Approved' ? 'green' : status === 'Overdue' ? 'red' : 'amber'
      );
    },

    setActivePlan: (plan) =>
      setState((prev) => ({
        ...prev,
        activePlan: plan,
      })),

    addBudgetItem: (item) => {
      setState((prev) => ({
        ...prev,
        budgetItems: [...prev.budgetItems, { ...item, id: `b-${Date.now()}` }],
      }));
      showToast('Line item added.', 'green');
    },

    updateBudgetPaid: (id, paid) => {
      setState((prev) => ({
        ...prev,
        budgetItems: prev.budgetItems.map((b) =>
          b.id === id ? { ...b, paid: Math.max(0, paid) } : b
        ),
      }));
      showToast('Paid amount updated.', 'green');
    },

    updateMapVenueStatus: (id, status, problemNote) => {
      setState((prev) => ({
        ...prev,
        mapVenues: prev.mapVenues.map((v) =>
          v.id === id
            ? {
                ...v,
                status,
                problemNote: status === 'Problem' ? problemNote || v.problemNote || 'Issue logged. Check with team lead.' : undefined,
              }
            : v
        ),
      }));
      showToast(`Venue status set to ${status}.`, status === 'Problem' ? 'red' : status === 'Setup' ? 'amber' : 'green');
    },

    addScheduleSlot: (slot) => {
      setState((prev) => {
        const overlapping = prev.scheduleSlots.some(
          (s) =>
            s.day === slot.day &&
            s.venueId === slot.venueId &&
            slot.startHour < s.endHour &&
            slot.endHour > s.startHour
        );
        return {
          ...prev,
          scheduleSlots: [
            ...prev.scheduleSlots,
            {
              ...slot,
              id: `s-${Date.now()}`,
              clash: overlapping,
              clashReason: overlapping
                ? `Overlaps with an existing booking at this venue (${slot.startHour}:00 – ${slot.endHour}:00).`
                : undefined,
            },
          ],
        };
      });
      showToast('Schedule slot added.', 'green');
    },

    resolveScheduleClash: (slotId, resolution) => {
      setState((prev) => ({
        ...prev,
        scheduleSlots: prev.scheduleSlots.map((s) =>
          s.id === slotId
            ? {
                ...s,
                venueId: resolution.venueId ?? s.venueId,
                startHour: resolution.startHour,
                endHour: resolution.endHour,
                title: s.title.replace(/^Clash:\s*/i, 'Setup: '),
                clash: false,
                clashReason: undefined,
              }
            : s
        ),
      }));
      showToast('Clash resolved.', 'green');
    },

    addVendor: (vendor) => {
      setState((prev) => ({
        ...prev,
        vendors: [...prev.vendors, { ...vendor, id: `v-${Date.now()}` }],
      }));
      showToast('Vendor added.', 'green');
    },

    updateVendorDraft: (id, draftSubject, draftBody) =>
      setState((prev) => ({
        ...prev,
        vendors: prev.vendors.map((v) =>
          v.id === id ? { ...v, draftSubject, draftBody } : v
        ),
      })),

    sendVendorRequest: (id) => {
      setState((prev) => ({
        ...prev,
        vendors: prev.vendors.map((v) =>
          v.id === id
            ? {
                ...v,
                status: v.status === 'Paid' || v.status === 'Confirmed' ? v.status : 'Quoted',
                lastSentAt: nowTimeLabel(),
              }
            : v
        ),
      }));
      showToast('Quote request sent.', 'green');
    },

    updateVendorStatus: (id, status) =>
      setState((prev) => ({
        ...prev,
        vendors: prev.vendors.map((v) => (v.id === id ? { ...v, status } : v)),
      })),

    addShift: (shift) => {
      setState((prev) => ({
        ...prev,
        shifts: [...prev.shifts, { ...shift, id: `sh-${Date.now()}`, assignedVolunteers: [] }],
      }));
      showToast('Shift added.', 'green');
    },

    assignSpareToShift: (spareId, shiftId) => {
      const spare = state.spareVolunteers.find((s) => s.id === spareId);
      const shift = state.shifts.find((s) => s.id === shiftId);
      if (!spare || !shift) return { ok: false, error: 'Shift or volunteer not found.' };
      if (spare.hoursUsed + shift.hours > 6) {
        return {
          ok: false,
          error: `Exceeds 6 hrs max rule: ${spare.name} already has ${spare.hoursUsed} hrs (${spare.hoursUsed + shift.hours} hrs total).`,
        };
      }
      if (shift.assigned >= shift.required) {
        return { ok: false, error: 'This shift is already full.' };
      }
      setState((prev) => ({
        ...prev,
        shifts: prev.shifts.map((s) =>
          s.id === shiftId
            ? {
                ...s,
                assigned: s.assigned + 1,
                assignedVolunteers: [...s.assignedVolunteers, spare.name],
              }
            : s
        ),
        spareVolunteers: prev.spareVolunteers.map((sp) =>
          sp.id === spareId ? { ...sp, hoursUsed: sp.hoursUsed + shift.hours } : sp
        ),
      }));
      showToast(`Assigned ${spare.name} to ${shift.role}.`, 'green');
      return { ok: true };
    },

    addRisk: (risk) => {
      setState((prev) => ({
        ...prev,
        risks: [...prev.risks, { ...risk, id: `r-${Date.now()}` }],
      }));
      showToast('Risk logged.', 'green');
    },

    updateRiskStatus: (id, status) => {
      setState((prev) => ({
        ...prev,
        risks: prev.risks.map((r) => (r.id === id ? { ...r, status } : r)),
      }));
      showToast(`Risk marked ${status}.`, status === 'Open' ? 'red' : status === 'Watch' ? 'amber' : 'green');
    },

    setActiveScenario: (scenarioId) =>
      setState((prev) => ({
        ...prev,
        activeScenarioId: scenarioId,
        whatIfDecision: 'pending',
      })),

    acceptWhatIf: () => {
      const scenario = WHAT_IF_SCENARIOS.find((s) => s.id === state.activeScenarioId) || WHAT_IF_SCENARIOS[0];
      const nextTotal = scenario.rows.reduce((sum, r) => sum + r.after, 0);
      setState((prev) => ({
        ...prev,
        whatIfDecision: 'accepted',
        activePlan: scenario.targetPlan,
        festDetails: { ...prev.festDetails, totalBudget: nextTotal },
      }));
      showToast(`Scenario accepted. Budget switched to ${scenario.targetPlan === 'save' ? 'Save Money' : 'Big Show'}.`, 'green');
    },

    rejectWhatIf: () => {
      setState((prev) => ({ ...prev, whatIfDecision: 'rejected' }));
      showToast('Scenario rejected. Active plan unchanged.', 'amber');
    },

    resetWhatIf: () => {
      setState((prev) => ({ ...prev, whatIfDecision: 'pending' }));
      showToast('Scenario reset.', 'neutral');
    },

    markCannotAttend: (shiftId, reason) => {
      setState((prev) => ({
        ...prev,
        volunteerMobileShifts: prev.volunteerMobileShifts.map((s) =>
          s.id === shiftId
            ? { ...s, status: 'Replacement requested', cannotAttendReason: reason }
            : s
        ),
      }));
      showToast('Team lead notified. Replacement requested.', 'amber');
    },

    reinstateVolunteerShift: (shiftId) => {
      setState((prev) => ({
        ...prev,
        volunteerMobileShifts: prev.volunteerMobileShifts.map((s) =>
          s.id === shiftId
            ? { ...s, status: 'Confirmed', cannotAttendReason: undefined }
            : s
        ),
      }));
      showToast('Shift confirmed again.', 'green');
    },

    applyAgentCase: (caseId, whyNote, overrides) => {
      setState((prev) => {
        const snapshot = JSON.stringify({ ...prev, changeHistory: [] });
        const timestamp = nowTimeLabel();
        const res = applyDisruptionToState(prev, caseId, overrides);
        if (!res) return prev;
        return {
          ...res.next,
          changeHistory: [
            {
              id: `ch-${Date.now()}`,
              timestamp,
              who: prev.userName,
              what: res.what,
              why: whyNote,
              snapshot,
            },
            ...res.next.changeHistory,
          ],
        };
      });
      showToast('Plan updated and logged to change history.', 'green');
    },

    undoHistoryEntry: (entryId) => {
      setState((prev) => {
        const entry = prev.changeHistory.find((e) => e.id === entryId);
        if (!entry) return prev;
        try {
          const restored = JSON.parse(entry.snapshot) as FestState;
          return {
            ...restored,
            changeHistory: prev.changeHistory.filter((e) => e.id !== entryId),
          };
        } catch {
          return prev;
        }
      });
      showToast('Change undone. Previous state restored.', 'amber');
    },

    addEquipmentBooking: (booking) => {
      setState((prev) => ({
        ...prev,
        equipmentBookings: [...prev.equipmentBookings, { ...booking, id: `eq-${Date.now()}` }],
      }));
      showToast('Equipment booking added.', 'green');
    },

    deleteEquipmentBooking: (id) => {
      setState((prev) => ({
        ...prev,
        equipmentBookings: prev.equipmentBookings.filter((e) => e.id !== id),
      }));
      showToast('Equipment booking removed.', 'neutral');
    },

    updateSponsorReceived: (id, received) => {
      setState((prev) => ({
        ...prev,
        sponsors: prev.sponsors.map((s) => {
          if (s.id !== id) return s;
          const clean = Math.max(0, received);
          const status =
            clean >= s.promised ? 'Received' : clean > 0 ? 'Partial' : 'Promised';
          return { ...s, received: clean, status };
        }),
      }));
      showToast('Sponsor receipt updated.', 'green');
    },

    markSponsorWithdrawn: (id) => {
      setState((prev) => ({
        ...prev,
        sponsors: prev.sponsors.map((s) =>
          s.id === id ? { ...s, status: 'Withdrawn' } : s
        ),
      }));
      showToast('Sponsor marked withdrawn. Check Re-plan & Watch.', 'red');
    },

    reportIncident: (incident) => {
      setState((prev) => ({
        ...prev,
        incidents: [
          {
            ...incident,
            id: `inc-${Date.now()}`,
            reportedAt: nowTimeLabel(),
            status: 'Open',
          },
          ...prev.incidents,
        ],
      }));
      showToast('Problem reported to Admin Watch.', 'amber');
    },

    resolveIncident: (id) => {
      setState((prev) => ({
        ...prev,
        incidents: prev.incidents.map((i) =>
          i.id === id ? { ...i, status: 'Resolved' } : i
        ),
      }));
      showToast('Incident marked resolved.', 'green');
    },

    resetAllData: () => {
      localStorage.removeItem(STORAGE_KEY);
      setState(INITIAL_STATE);
      showToast('Demo data reset.', 'neutral');
    },

    chatOpen,
    setChatOpen,
    chatMessages,
    chatLoading,
    pendingPlan,
    setPendingPlan,
    geminiApiKey,
    setGeminiApiKey,
    executeAgentPlan: (plan) => {
      let outcome: { ok: boolean; error?: string } = { ok: false };
      setState((prev) => {
        const res = applyPlanToState(prev, plan, nowTimeLabel());
        outcome = { ok: res.ok, error: res.error };
        return res.ok ? res.state : prev;
      });
      if (outcome.ok) {
        setPendingPlan(null);
        showToast(`Applied "${plan.title}" and saved Undo snapshot.`, 'green');
      } else if (outcome.error) {
        showToast(outcome.error, 'red');
      }
      return outcome;
    },
    sendChatMessage: async (prompt) => {
      const trimmed = prompt.trim();
      if (!trimmed) return;
      const ts = nowTimeLabel();
      const userMsg: AgentChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
        timestamp: ts,
      };
      setChatMessages((prev) => [...prev, userMsg]);

      const lower = trimmed.toLowerCase();
      if (
        pendingPlan &&
        pendingPlan.passes &&
        (lower === 'apply' || lower === 'yes' || lower === 'confirm' || lower === 'accept' || lower === 'do it')
      ) {
        let outcome: { ok: boolean; error?: string } = { ok: false };
        setState((prev) => {
          const res = applyPlanToState(prev, pendingPlan, ts);
          outcome = { ok: res.ok, error: res.error };
          return res.ok ? res.state : prev;
        });
        const doneText = outcome.ok
          ? `Applied "${pendingPlan.title}". All views updated and logged to Change history with Undo.`
          : `Could not apply plan: ${outcome.error}`;
        if (outcome.ok) {
          setPendingPlan(null);
          showToast(`Applied "${pendingPlan.title}".`, 'green');
        }
        setChatMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now() + 1}`,
            role: 'assistant',
            timestamp: nowTimeLabel(),
            text: doneText,
            checkedTools: outcome.ok ? ['Executed', 'Undo logged'] : ['Blocked'],
          },
        ]);
        return;
      }

      setChatLoading(true);
      const reply = geminiApiKey
        ? await askGeminiAgent(trimmed, state, geminiApiKey, pendingPlan)
        : processAgentPrompt(trimmed, state, pendingPlan);
      setChatLoading(false);

      if (reply.plan) {
        setPendingPlan(reply.plan);
      } else if (reply.checkedTools?.includes('Cancelled')) {
        setPendingPlan(null);
      }

      const botMsg: AgentChatMessage = {
        id: `a-${Date.now() + 1}`,
        role: 'assistant',
        timestamp: nowTimeLabel(),
        ...reply,
      };
      setChatMessages((prev) => [...prev, botMsg]);
    },
    appendAssistantNote: (text) => {
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          timestamp: nowTimeLabel(),
          text,
          checkedTools: ['Updated'],
        },
      ]);
    },
    clearChat: () => {
      setChatMessages([
        {
          id: 'welcome',
          role: 'assistant',
          timestamp: nowTimeLabel(),
          checkedTools: ['Live fest state'],
          text: 'Chat cleared. Report a change or ask about Tarang 2027 anytime.',
        },
      ]);
    },
  };

  return <FestContext.Provider value={value}>{children}</FestContext.Provider>;
}

export function useFest() {
  const ctx = useContext(FestContext);
  if (!ctx) throw new Error('useFest must be used inside FestProvider');
  return ctx;
}
