import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { INITIAL_STATE, WHAT_IF_SCENARIOS } from '../data/seed';
import {
  createScheduleSlotApi,
  fetchScheduleSlotsApi,
  resolveScheduleSlotApi,
  type ApiScheduleSlot,
} from '../data/scheduleApi';
import {
  addBudgetItemApi,
  applyWhatIfScenarioApi,
  fetchBudgetApi,
  fetchSponsorsApi,
  fetchWhatIfApi,
  markSponsorWithdrawnApi,
  switchBudgetPlanApi,
  updateBudgetAllocationsApi,
  type BudgetSummaryResponse,
  type WhatIfStateResponse,
} from '../data/financeApi';
import {
  fetchFestSetup,
  updateFestDetailsApi,
  updateVenueApi,
  type ApiVenue,
  type FestSetupBundle,
} from '../data/setupApi';
import {
  approveApprovalApi,
  createTaskApi,
  fetchTasksAndApprovalsApi,
  updateTaskApi,
} from '../data/tasksApi';
import {
  createRiskApi,
  createVendorApi,
  fetchRisksApi,
  fetchVendorsApi,
  replaceVendorApi,
  updateRiskStatusApi,
} from '../data/vendorsRisksApi';
import {
  assignVolunteerToShiftApi,
  fetchIncidentsApi,
  fetchOrganiserVolunteersApi,
  resolveIncidentApi,
  type OrganiserVolunteersResponse,
} from '../data/volunteersApi';
import { useAuth } from './AuthContext';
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
  SponsorItem,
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
import {
  findBudgetItem,
  matchesBudgetCategoryKey,
  type AgentPlan,
  type PlannedOperation,
} from '../agent/planner';
import { applyDisruptionToState, applyPlanToState } from '../agent/executor';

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

  // Backend sync helpers (Phase 3+)
  syncSetupBundle: (bundle: FestSetupBundle) => void;
  syncVenues: (venues: ApiVenue[]) => void;
  syncScheduleSlots: (slots: ApiScheduleSlot[]) => void;
  syncTasks: (tasks: TaskItem[]) => void;
  syncApprovals: (approvals: ApprovalItem[]) => void;
  syncVolunteersData: (data: OrganiserVolunteersResponse) => void;
  syncIncidents: (incidents: IncidentReport[]) => void;
  syncBudgetSummary: (summary: BudgetSummaryResponse) => void;
  syncVendors: (vendors: VendorItem[]) => void;
  syncRisks: (risks: RiskItem[]) => void;
  syncSponsors: (sponsors: SponsorItem[]) => void;
  syncWhatIfState: (data: WhatIfStateResponse) => void;
  refreshFestData: () => Promise<void>;

  // Reset
  resetAllData: () => void;
}

const FestContext = createContext<FestContextValue | null>(null);

export function FestProvider({ children }: { children: ReactNode }) {
  const { status: authStatus, activeFestId, activeRole } = useAuth();
  const [state, setState] = useState<FestState>(INITIAL_STATE);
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
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (message: string, tone: 'green' | 'amber' | 'red' | 'neutral' = 'green') => {
    setToast({ message, tone });
  };

  const dismissToast = () => setToast(null);

  const mapApiVenuesToSetup = (venues: ApiVenue[]): BlueprintVenue[] =>
    venues.map((v) => ({
      id: v.id,
      name: v.name,
      type: v.type,
      capacity: v.capacity,
      exits: v.exits,
      powerPoints: v.powerPoints,
      x: v.x,
      y: v.y,
      w: v.w,
      h: v.h,
    }));

  const mapApiVenuesToMap = (
    venues: ApiVenue[],
    prevMap: FestState['mapVenues']
  ): FestState['mapVenues'] =>
    venues.map((v) => {
      const existing = prevMap.find((m) => m.id === v.id);
      return {
        id: v.id,
        name: v.name,
        type: v.type,
        capacity: v.capacity,
        exits: v.exits,
        exitsDetail: v.exitsDetail || `${v.exits} exits`,
        powerPoints: v.powerPointsDetail || `${v.powerPoints} points`,
        status: v.status,
        problemNote: v.problemNote ?? undefined,
        currentEvent: existing?.currentEvent ?? 'No event scheduled',
        eventTime: existing?.eventTime ?? '—',
        teamLead: v.teamLeadName ?? existing?.teamLead ?? 'Unassigned',
        teamLeadPhone: v.teamLeadPhone ?? existing?.teamLeadPhone ?? '—',
        nextEvent: existing?.nextEvent ?? 'None',
      };
    });

  const syncSetupBundle = useCallback((bundle: FestSetupBundle) => {
    setState((prev) => ({
      ...prev,
      festDetails: {
        name: bundle.festDetails.name,
        type: bundle.festDetails.type,
        startDate: bundle.festDetails.startDate,
        endDate: bundle.festDetails.endDate,
        expectedCrowd: bundle.festDetails.expectedCrowd,
        totalBudget: bundle.festDetails.totalBudget,
        backupReserveTarget: bundle.festDetails.backupReserveTarget,
      },
      setupDraftSavedAt: bundle.setupDraftSavedAt || prev.setupDraftSavedAt,
      blueprintFileName: bundle.blueprintFileName,
      priorities: bundle.priorities.map((p) => ({
        id: p.id,
        label: p.label,
        description: p.description,
      })),
      activePlan: bundle.activePlan,
      setupVenues: mapApiVenuesToSetup(bundle.venues),
      mapVenues: mapApiVenuesToMap(bundle.venues, prev.mapVenues),
    }));
  }, []);

  const syncVenues = useCallback((venues: ApiVenue[]) => {
    setState((prev) => ({
      ...prev,
      setupVenues: mapApiVenuesToSetup(venues),
      mapVenues: mapApiVenuesToMap(venues, prev.mapVenues),
    }));
  }, []);

  const syncScheduleSlots = useCallback((slots: ApiScheduleSlot[]) => {
    setState((prev) => ({
      ...prev,
      scheduleSlots: slots.map((s) => ({
        id: s.id,
        day: s.day,
        venueId: s.venueId,
        title: s.title,
        kind: s.kind,
        startHour: s.startHour,
        endHour: s.endHour,
        clash: s.clash,
        clashReason: s.clashReason ?? undefined,
      })),
    }));
  }, []);

  const syncTasks = useCallback((tasks: TaskItem[]) => {
    setState((prev) => ({
      ...prev,
      tasks,
    }));
  }, []);

  const syncApprovals = useCallback((approvals: ApprovalItem[]) => {
    setState((prev) => ({
      ...prev,
      approvals,
    }));
  }, []);

  const syncVolunteersData = useCallback((data: OrganiserVolunteersResponse) => {
    setState((prev) => ({
      ...prev,
      shifts: data.shifts.map((s) => ({
        id: s.id,
        day: s.day,
        role: s.role,
        venue: s.venueLabel,
        timeRange: s.timeRange,
        hours: s.hours,
        assigned: s.assignedCount,
        required: s.requiredCount,
        teamLead: s.teamLeadName,
        assignedVolunteers: s.assignedVolunteers.map((v) => v.name),
      })),
      teamLeads: data.teamLeads.map((l) => ({
        id: l.id,
        name: l.name,
        area: l.area,
        phone: l.phone,
      })),
      spareVolunteers: data.volunteers
        .filter((v) => v.isSpare)
        .map((v) => ({
          id: v.id,
          name: v.name,
          year: v.year || '2nd year',
          hoursUsed: v.hoursUsed,
          preferredRole: v.preferredRole || 'General',
        })),
    }));
  }, []);

  const syncIncidents = useCallback((incidents: IncidentReport[]) => {
    setState((prev) => ({
      ...prev,
      incidents,
    }));
  }, []);

  const syncBudgetSummary = useCallback((summary: BudgetSummaryResponse) => {
    setState((prev) => ({
      ...prev,
      activePlan: summary.activePlan,
      budgetItems: summary.items,
      festDetails: {
        ...prev.festDetails,
        totalBudget: summary.totalBudgetSetting,
        backupReserveTarget: summary.backupReserveTarget,
      },
    }));
  }, []);

  const syncVendors = useCallback((vendors: VendorItem[]) => {
    setState((prev) => ({
      ...prev,
      vendors,
    }));
  }, []);

  const syncRisks = useCallback((risks: RiskItem[]) => {
    setState((prev) => ({
      ...prev,
      risks,
    }));
  }, []);

  const syncSponsors = useCallback((sponsors: SponsorItem[]) => {
    setState((prev) => ({
      ...prev,
      sponsors,
    }));
  }, []);

  const syncWhatIfState = useCallback((data: WhatIfStateResponse) => {
    setState((prev) => ({
      ...prev,
      whatIfDecision: data.decision,
      activeScenarioId: data.activeScenarioId || prev.activeScenarioId,
    }));
  }, []);

  const refreshBackendState = useCallback(
    async (festId: string) => {
      const [
        bundle,
        scheduleRes,
        tasksRes,
        volRes,
        incRes,
        budgetRes,
        vendorsRes,
        risksRes,
        sponsorsRes,
        whatIfRes,
      ] = await Promise.all([
        fetchFestSetup(festId),
        fetchScheduleSlotsApi(festId),
        fetchTasksAndApprovalsApi(festId),
        fetchOrganiserVolunteersApi(festId),
        fetchIncidentsApi(festId),
        fetchBudgetApi(festId),
        fetchVendorsApi(festId),
        fetchRisksApi(festId),
        fetchSponsorsApi(festId),
        fetchWhatIfApi(festId),
      ]);
      syncSetupBundle(bundle);
      syncScheduleSlots(scheduleRes.slots);
      syncTasks(tasksRes.tasks);
      syncApprovals(tasksRes.approvals);
      syncVolunteersData(volRes);
      syncIncidents(incRes.incidents);
      syncBudgetSummary(budgetRes);
      syncVendors(vendorsRes.vendors);
      syncRisks(risksRes.risks);
      syncSponsors(sponsorsRes.sponsors);
      syncWhatIfState(whatIfRes);
    },
    [
      syncSetupBundle,
      syncScheduleSlots,
      syncTasks,
      syncApprovals,
      syncVolunteersData,
      syncIncidents,
      syncBudgetSummary,
      syncVendors,
      syncRisks,
      syncSponsors,
      syncWhatIfState,
    ]
  );

  const refreshFestData = useCallback(async () => {
    if (!activeFestId || activeRole !== 'organiser') return;
    await refreshBackendState(activeFestId);
  }, [activeFestId, activeRole, refreshBackendState]);

  const persistDisruptionCaseToBackend = useCallback(
    async (
      festId: string,
      caseId: AgentCaseId,
      baseState: FestState,
      overrides?: { vendorName?: string; vendorQuote?: number; coverCost?: number }
    ) => {
      if (caseId === 'sponsor-withdraws') {
        const wi = await fetchWhatIfApi(festId);
        const target =
          wi.scenarios.find((s) => s.slug === 'sponsor-withdraw-2l') ||
          wi.scenarios.find((s) => s.targetPlan === 'save') ||
          wi.scenarios[0];
        if (target) {
          const budget = await applyWhatIfScenarioApi(festId, target.id);
          syncBudgetSummary(budget);
          const updatedWi = await fetchWhatIfApi(festId);
          syncWhatIfState(updatedWi);
        } else {
          const budget = await switchBudgetPlanApi(festId, 'save');
          syncBudgetSummary(budget);
        }
        const sponsor = baseState.sponsors.find(
          (s) => s.id === 'spn2' || s.name.toLowerCase().includes('finserve')
        );
        if (sponsor && sponsor.status !== 'Withdrawn') {
          const spRes = await markSponsorWithdrawnApi(festId, sponsor.id);
          syncSponsors(spRes.sponsors);
        }
      } else if (caseId === 'vendor-cancels') {
        const stageItem = findBudgetItem(baseState.budgetItems, 'stage');
        const reserveItem = findBudgetItem(baseState.budgetItems, 'reserve');
        const stageAmt = stageItem?.amounts[baseState.activePlan] ?? 160000;
        const reserveAmt = reserveItem?.amounts[baseState.activePlan] ?? 0;
        const chosenName = overrides?.vendorName || 'SoundWave Events';
        const chosenQuote = overrides?.vendorQuote ?? 178000;
        const extra = Math.max(0, chosenQuote - stageAmt);

        const soundVendor =
          baseState.vendors.find((v) => v.id === 'v1') ||
          baseState.vendors.find((v) => v.service.toLowerCase().includes('sound'));
        if (soundVendor) {
          const vRes = await replaceVendorApi(festId, soundVendor.id, {
            name: chosenName,
            quote: chosenQuote,
            status: 'Confirmed',
          });
          syncVendors(vRes.vendors);
        }
        const updates: Array<{ id?: string; category?: string; amount: number }> = [];
        if (stageItem) {
          updates.push({ id: stageItem.id, category: stageItem.category, amount: stageAmt + extra });
        }
        if (reserveItem) {
          updates.push({
            id: reserveItem.id,
            category: reserveItem.category,
            amount: Math.max(0, reserveAmt - extra),
          });
        }
        if (updates.length > 0) {
          const budget = await updateBudgetAllocationsApi(festId, { updates });
          syncBudgetSummary(budget);
        }
      } else if (caseId === 'rain-forecast') {
        const coverCost = overrides?.coverCost ?? 25000;
        const logisticsItem = findBudgetItem(baseState.budgetItems, 'logistics');
        const reserveItem = findBudgetItem(baseState.budgetItems, 'reserve');
        const logAmt = logisticsItem?.amounts[baseState.activePlan] ?? 80000;
        const reserveAmt = reserveItem?.amounts[baseState.activePlan] ?? 0;
        const updates: Array<{ id?: string; category?: string; amount: number }> = [];
        if (logisticsItem) {
          updates.push({
            id: logisticsItem.id,
            category: logisticsItem.category,
            amount: logAmt + coverCost,
          });
        }
        if (reserveItem) {
          updates.push({
            id: reserveItem.id,
            category: reserveItem.category,
            amount: Math.max(0, reserveAmt - coverCost),
          });
        }
        if (updates.length > 0) {
          const budget = await updateBudgetAllocationsApi(festId, { updates });
          syncBudgetSummary(budget);
        }
        const rainRisk =
          baseState.risks.find((r) => r.id === 'r5') ||
          baseState.risks.find(
            (r) =>
              r.title.toLowerCase().includes('drizzle') ||
              r.title.toLowerCase().includes('rain')
          );
        if (rainRisk) {
          const rRes = await updateRiskStatusApi(festId, rainRisk.id, 'Mitigated');
          syncRisks(rRes.risks);
        }
      }
    },
    [syncBudgetSummary, syncWhatIfState, syncSponsors, syncVendors, syncRisks]
  );

  const persistOperationsToBackend = useCallback(
    async (festId: string, operations: PlannedOperation[], baseState: FestState) => {
      for (const op of operations) {
        if (op.type === 'switch_plan') {
          const b = await switchBudgetPlanApi(festId, op.plan);
          syncBudgetSummary(b);
        } else if (op.type === 'set_budget_allocations') {
          const b = await updateBudgetAllocationsApi(festId, {
            totalBudget: op.totalBudget,
            updates: op.allocations.map((a) => ({
              id: a.categoryId,
              category: a.categoryName,
              amount: a.amount,
            })),
          });
          syncBudgetSummary(b);
        } else if (op.type === 'adjust_budget_category') {
          const reserveItem = findBudgetItem(baseState.budgetItems, 'reserve');
          const reserveAmt = reserveItem?.amounts[baseState.activePlan] ?? 0;
          const updates: Array<{ id?: string; category?: string; amount: number }> = [
            { id: op.categoryId, category: op.categoryName, amount: op.newAmount },
          ];
          if (op.useReserveDelta && reserveItem && !matchesBudgetCategoryKey(reserveItem, op.categoryId)) {
            updates.push({
              id: reserveItem.id,
              category: reserveItem.category,
              amount: Math.max(0, reserveAmt - op.useReserveDelta),
            });
          }
          const b = await updateBudgetAllocationsApi(festId, { updates });
          syncBudgetSummary(b);
        } else if (op.type === 'add_budget_item') {
          const b = await addBudgetItemApi(festId, {
            category: op.category,
            priority: op.priority,
            amount: op.amount,
            paid: 0,
            dueDate: op.dueDate,
          });
          syncBudgetSummary(b);
        } else if (op.type === 'add_schedule_slot') {
          await createScheduleSlotApi(festId, {
            venueId: op.venueId,
            day: op.day,
            title: op.title,
            kind: op.kind,
            startHour: op.startHour,
            endHour: op.endHour,
          });
          const sRes = await fetchScheduleSlotsApi(festId);
          syncScheduleSlots(sRes.slots);
        } else if (op.type === 'move_schedule_slot') {
          await resolveScheduleSlotApi(festId, op.slotId, {
            venueId: op.targetVenueId,
            startHour: op.startHour,
            endHour: op.endHour,
          });
          const sRes = await fetchScheduleSlotsApi(festId);
          syncScheduleSlots(sRes.slots);
        } else if (op.type === 'add_task') {
          const tRes = await createTaskApi(festId, {
            title: op.title,
            area: op.area,
            owner: op.owner,
            due: op.due,
            status: op.status,
          });
          syncTasks(tRes.tasks);
        } else if (op.type === 'complete_task') {
          const tRes = await updateTaskApi(festId, op.taskId, { status: 'Done' });
          syncTasks(tRes.tasks);
        } else if (op.type === 'approve_item') {
          const aRes = await approveApprovalApi(festId, op.approvalId);
          syncApprovals(aRes.approvals);
        } else if (op.type === 'add_vendor') {
          const vRes = await createVendorApi(festId, {
            name: op.name,
            service: op.service,
            quote: op.quote,
            status: 'Pending',
            deadline: op.deadline,
            backupVendor: op.backupVendor,
            backupPhone: '+91 98200 00000',
            contactPerson: op.name,
            phone: '+91 98200 00001',
            email: 'vendor@college.edu',
            draftSubject: `Quote request: ${op.service}`,
            draftBody: `Please share a quote within ₹${op.quote.toLocaleString('en-IN')}.`,
          });
          syncVendors(vRes.vendors);
        } else if (op.type === 'replace_vendor') {
          const vRes = await replaceVendorApi(festId, op.vendorId, {
            name: op.vendorName,
            quote: op.quote,
            status: 'Confirmed',
          });
          syncVendors(vRes.vendors);
          const stageItem = findBudgetItem(baseState.budgetItems, 'stage');
          const reserveItem = findBudgetItem(baseState.budgetItems, 'reserve');
          const stageAmt = stageItem?.amounts[baseState.activePlan] ?? 160000;
          const reserveAmt = reserveItem?.amounts[baseState.activePlan] ?? 0;
          const extra = Math.max(0, op.quote - stageAmt);
          if (extra > 0 && stageItem && reserveItem) {
            const b = await updateBudgetAllocationsApi(festId, {
              updates: [
                { id: stageItem.id, category: stageItem.category, amount: stageAmt + extra },
                { id: reserveItem.id, category: reserveItem.category, amount: Math.max(0, reserveAmt - extra) },
              ],
            });
            syncBudgetSummary(b);
          }
        } else if (op.type === 'assign_spare_volunteer') {
          await assignVolunteerToShiftApi(festId, op.shiftId, op.spareId);
          const volRes = await fetchOrganiserVolunteersApi(festId);
          syncVolunteersData(volRes);
        } else if (op.type === 'add_risk') {
          const rRes = await createRiskApi(festId, {
            title: op.title,
            likelihood: op.likelihood,
            impact: op.impact,
            owner: op.owner,
            warningSign: op.warningSign,
            actionPlan: op.actionPlan,
            status: op.status,
          });
          syncRisks(rRes.risks);
        } else if (op.type === 'update_risk_status') {
          const rRes = await updateRiskStatusApi(festId, op.riskId, op.status);
          syncRisks(rRes.risks);
        } else if (op.type === 'update_venue_status') {
          await updateVenueApi(festId, op.venueId, {
            status: op.status,
            problemNote: op.status === 'Problem' ? op.problemNote ?? null : null,
          });
          const setupRes = await fetchFestSetup(festId);
          syncSetupBundle(setupRes);
        } else if (op.type === 'update_fest_details') {
          const setupRes = await updateFestDetailsApi(festId, {
            name: op.name,
            expectedCrowd: op.expectedCrowd,
            totalBudget: op.totalBudget,
          });
          syncSetupBundle(setupRes);
        } else if (op.type === 'apply_disruption_case') {
          await persistDisruptionCaseToBackend(festId, op.caseId, baseState, {
            vendorName: op.vendorName,
            vendorQuote: op.vendorQuote,
            coverCost: op.coverCost,
          });
        }
      }
    },
    [
      persistDisruptionCaseToBackend,
      syncApprovals,
      syncBudgetSummary,
      syncRisks,
      syncScheduleSlots,
      syncSetupBundle,
      syncTasks,
      syncVendors,
      syncVolunteersData,
    ]
  );

  useEffect(() => {
    if (authStatus !== 'authenticated' || activeRole !== 'organiser' || !activeFestId) {
      return;
    }
    let cancelled = false;
    void Promise.all([
      fetchFestSetup(activeFestId),
      fetchScheduleSlotsApi(activeFestId),
      fetchTasksAndApprovalsApi(activeFestId),
      fetchOrganiserVolunteersApi(activeFestId),
      fetchIncidentsApi(activeFestId),
      fetchBudgetApi(activeFestId),
      fetchVendorsApi(activeFestId),
      fetchRisksApi(activeFestId),
      fetchSponsorsApi(activeFestId),
      fetchWhatIfApi(activeFestId),
    ])
      .then(
        ([
          bundle,
          scheduleRes,
          tasksRes,
          volRes,
          incRes,
          budgetRes,
          vendorsRes,
          risksRes,
          sponsorsRes,
          whatIfRes,
        ]) => {
          if (!cancelled) {
            syncSetupBundle(bundle);
            syncScheduleSlots(scheduleRes.slots);
            syncTasks(tasksRes.tasks);
            syncApprovals(tasksRes.approvals);
            syncVolunteersData(volRes);
            syncIncidents(incRes.incidents);
            syncBudgetSummary(budgetRes);
            syncVendors(vendorsRes.vendors);
            syncRisks(risksRes.risks);
            syncSponsors(sponsorsRes.sponsors);
            syncWhatIfState(whatIfRes);
          }
        }
      )
      .catch(() => {
        // Individual pages surface detailed loading/error states
      });
    return () => {
      cancelled = true;
    };
  }, [
    authStatus,
    activeRole,
    activeFestId,
    syncSetupBundle,
    syncScheduleSlots,
    syncTasks,
    syncApprovals,
    syncVolunteersData,
    syncIncidents,
    syncBudgetSummary,
    syncVendors,
    syncRisks,
    syncSponsors,
    syncWhatIfState,
  ]);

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
      if (activeFestId) {
        void resolveScheduleSlotApi(activeFestId, slotId, resolution)
          .then(() => fetchScheduleSlotsApi(activeFestId))
          .then((res) => syncScheduleSlots(res.slots))
          .catch(() => {
            // Keep optimistic resolve
          });
      }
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
      if (activeFestId) {
        void updateRiskStatusApi(activeFestId, id, status)
          .then((res) => syncRisks(res.risks))
          .catch(() => {
            // Keep optimistic status
          });
      }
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
      const snapshotBase = state;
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
      if (activeFestId) {
        void persistDisruptionCaseToBackend(activeFestId, caseId, snapshotBase, overrides).catch(() => {
          // Local state updated
        });
      }
      showToast('Plan updated and logged to change history.', 'green');
    },

    undoHistoryEntry: (entryId) => {
      const entry = state.changeHistory.find((e) => e.id === entryId);
      if (!entry) return;
      let restoredState: FestState | null = null;
      try {
        restoredState = JSON.parse(entry.snapshot) as FestState;
      } catch {
        return;
      }
      setState((prev) => ({
        ...restoredState!,
        changeHistory: prev.changeHistory.filter((e) => e.id !== entryId),
      }));
      if (activeFestId && restoredState) {
        const target = restoredState;
        void updateBudgetAllocationsApi(activeFestId, {
          plan: target.activePlan,
          totalBudget: target.festDetails.totalBudget,
          updates: target.budgetItems.map((b) => ({
            id: b.id,
            category: b.category,
            amount: b.amounts[target.activePlan],
          })),
        })
          .then(async () => {
            await updateFestDetailsApi(activeFestId, {
              name: target.festDetails.name,
              expectedCrowd: target.festDetails.expectedCrowd,
              totalBudget: target.festDetails.totalBudget,
            });
            for (const v of target.vendors) {
              const curr = state.vendors.find((cv) => cv.id === v.id);
              if (curr && (curr.name !== v.name || curr.quote !== v.quote || curr.status !== v.status)) {
                await replaceVendorApi(activeFestId, v.id, {
                  name: v.name,
                  quote: v.quote,
                  status: v.status,
                });
              }
            }
            for (const r of target.risks) {
              const curr = state.risks.find((cr) => cr.id === r.id);
              if (curr && curr.status !== r.status) {
                await updateRiskStatusApi(activeFestId, r.id, r.status);
              }
            }
            for (const mv of target.mapVenues) {
              const curr = state.mapVenues.find((cm) => cm.id === mv.id);
              if (curr && curr.status !== mv.status) {
                await updateVenueApi(activeFestId, mv.id, {
                  status: mv.status,
                  problemNote: mv.problemNote ?? null,
                });
              }
            }
            await refreshBackendState(activeFestId);
          })
          .catch(() => {
            // Keep restored local state
          });
      }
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
      if (activeFestId) {
        void resolveIncidentApi(activeFestId, id)
          .then((res) => syncIncidents(res.incidents))
          .catch(() => {
            // Keep optimistic resolve
          });
      }
      showToast('Incident marked resolved.', 'green');
    },

    syncSetupBundle,
    syncVenues,
    syncScheduleSlots,
    syncTasks,
    syncApprovals,
    syncVolunteersData,
    syncIncidents,
    syncBudgetSummary,
    syncVendors,
    syncRisks,
    syncSponsors,
    syncWhatIfState,
    refreshFestData,

    resetAllData: () => {
      setState(INITIAL_STATE);
      showToast('State reset.', 'neutral');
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
      const preState = state;
      const res = applyPlanToState(preState, plan, nowTimeLabel());
      if (res.ok) {
        setState(res.state);
        setPendingPlan(null);
        if (activeFestId) {
          void persistOperationsToBackend(activeFestId, plan.operations, preState).catch(() => {
            // Keep optimistic state
          });
        }
        showToast(`Applied "${plan.title}" and saved Undo snapshot.`, 'green');
      } else if (res.error) {
        showToast(res.error, 'red');
      }
      return { ok: res.ok, error: res.error };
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
        const preState = state;
        const planToApply = pendingPlan;
        const outcome = applyPlanToState(preState, planToApply, ts);
        if (outcome.ok) {
          setState(outcome.state);
          setPendingPlan(null);
          if (activeFestId) {
            void persistOperationsToBackend(activeFestId, planToApply.operations, preState).catch(() => {
              // Keep optimistic state
            });
          }
          showToast(`Applied "${planToApply.title}".`, 'green');
        }
        const doneText = outcome.ok
          ? `Applied "${planToApply.title}". All views updated and logged to Change history with Undo.`
          : `Could not apply plan: ${outcome.error}`;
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
