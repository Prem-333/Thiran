import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  MapPin,
  Pencil,
  RotateCcw,
  Search,
  Store,
  Trash2,
  User,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import { fetchScheduleSlotsApi } from '../data/scheduleApi';
import {
  approveApprovalApi,
  createTaskApi,
  deleteTaskApi,
  fetchTasksAndApprovalsApi,
  toggleTaskDoneApi,
  updateApprovalStatusApi,
  updateTaskApi,
} from '../data/tasksApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type {
  ApprovalItem,
  BudgetPlanId,
  RiskItem,
  RiskStatus,
  StatusTone,
  TaskItem,
} from '../types/fest';
import {
  APP_TODAY_LABEL,
  daysUntilFest,
  formatINR,
  formatShortDate,
  levelLabel,
} from '../utils/format';

type TaskFilter = 'all' | 'open' | 'overdue' | 'done';
type ApprovalFilter = 'pending' | 'all';

const DEFAULT_AREAS = ['Logistics', 'Stage', 'Safety', 'Schedule', 'Volunteers', 'Marketing'];

const PLAN_LABELS: Record<BudgetPlanId, string> = {
  save: 'Save Money',
  balanced: 'Balanced',
  big: 'Big Show',
};

const TASK_SORT_ORDER: Record<TaskItem['status'], number> = {
  Overdue: 0,
  'Due today': 1,
  'In progress': 2,
  'On track': 3,
  Done: 4,
};

const TASK_STATUS_OPTIONS: TaskItem['status'][] = [
  'Overdue',
  'Due today',
  'In progress',
  'On track',
  'Done',
];

const APPROVAL_STATUS_OPTIONS: ApprovalItem['status'][] = [
  'Overdue',
  'Waiting',
  'Ready',
  'Approved',
];

function taskDueClasses(status: TaskItem['status']): string {
  if (status === 'Overdue') return 'font-semibold text-[#B91C1C]';
  if (status === 'Due today') return 'font-semibold text-[#92400E]';
  return 'font-medium text-[#374151]';
}

function taskSelectClasses(status: TaskItem['status']): string {
  if (status === 'Overdue') {
    return 'border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]';
  }
  if (status === 'Due today') {
    return 'border-[#FDE68A] bg-[#FFFBEB] text-[#92400E]';
  }
  if (status === 'On track') {
    return 'border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]';
  }
  return 'border-[#E5E7EB] bg-[#F3F4F6] text-[#374151]';
}

function approvalTone(status: ApprovalItem['status']): StatusTone {
  if (status === 'Overdue') return 'red';
  if (status === 'Waiting') return 'amber';
  if (status === 'Approved') return 'green';
  return 'neutral';
}

function riskSeverity(score: number): { label: 'High' | 'Medium' | 'Low'; tone: StatusTone } {
  if (score >= 12) return { label: 'High', tone: 'red' };
  if (score >= 6) return { label: 'Medium', tone: 'amber' };
  return { label: 'Low', tone: 'green' };
}

function TaskDonut({
  counts,
  total,
}: {
  counts: { overdue: number; dueToday: number; inProgress: number; onTrack: number; done: number };
  total: number;
}) {
  const radius = 34;
  const circumference = 2 * Math.PI * radius;

  const segments = [
    { key: 'done', value: counts.done, color: '#16A34A' },
    { key: 'onTrack', value: counts.onTrack, color: '#22C55E' },
    { key: 'inProgress', value: counts.inProgress, color: '#1F4FD8' },
    { key: 'dueToday', value: counts.dueToday, color: '#D97706' },
    { key: 'overdue', value: counts.overdue, color: '#DC2626' },
  ].filter((s) => s.value > 0);

  let offset = 0;

  return (
    <div className="relative flex h-[92px] w-[92px] shrink-0 items-center justify-center">
      <svg viewBox="0 0 88 88" className="h-[92px] w-[92px] -rotate-90" aria-hidden="true">
        <circle cx="44" cy="44" r={radius} fill="none" stroke="#E5E7EB" strokeWidth="10" />
        {total > 0 &&
          segments.map((seg) => {
            const segLen = (seg.value / total) * circumference;
            const dashOffset = -offset;
            offset += segLen;
            return (
              <circle
                key={seg.key}
                cx="44"
                cy="44"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth="10"
                strokeDasharray={`${segLen} ${circumference - segLen}`}
                strokeDashoffset={dashOffset}
              />
            );
          })}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[18px] font-semibold leading-5 text-[#111827] tabular-nums">
          {total > 0 ? `${Math.round((counts.done / total) * 100)}%` : '0%'}
        </span>
        <span className="text-[11px] text-[#6B7280]">done</span>
      </div>
    </div>
  );
}

const EMPTY_TASK_FORM = {
  title: '',
  area: 'Logistics',
  owner: 'Rohan Kulkarni',
  due: 'Tomorrow',
  status: 'Due today' as TaskItem['status'],
};

export function DashboardPage() {
  const { activeFestId } = useAuth();
  const {
    state,
    syncTasks,
    syncApprovals,
    syncScheduleSlots,
    updateRiskStatus,
    showToast,
  } = useFest();

  const [opsLoading, setOpsLoading] = useState(Boolean(activeFestId));
  const [opsError, setOpsError] = useState<string | null>(null);
  const [mutating, setMutating] = useState(false);

  const loadTasksAndSchedule = useCallback(
    async (festId: string) => {
      setOpsLoading(true);
      setOpsError(null);
      try {
        const [opsRes, schedRes] = await Promise.all([
          fetchTasksAndApprovalsApi(festId),
          fetchScheduleSlotsApi(festId),
        ]);
        syncTasks(opsRes.tasks);
        syncApprovals(opsRes.approvals);
        syncScheduleSlots(schedRes.slots);
      } catch (err) {
        setOpsError(
          err instanceof ApiError ? err.message : 'Unable to load dashboard tasks and approvals.'
        );
      } finally {
        setOpsLoading(false);
      }
    },
    [syncApprovals, syncScheduleSlots, syncTasks]
  );

  useEffect(() => {
    if (!activeFestId) {
      setOpsLoading(false);
      setOpsError(null);
      return;
    }
    void loadTasksAndSchedule(activeFestId);
  }, [activeFestId, loadTasksAndSchedule]);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskForm, setTaskForm] = useState(EMPTY_TASK_FORM);
  const [lastDeletedTask, setLastDeletedTask] = useState<TaskItem | null>(null);
  const [lastApprovedItem, setLastApprovedItem] = useState<{
    id: string;
    title: string;
    previousStatus: ApprovalItem['status'];
  } | null>(null);

  const [reviewApprovalId, setReviewApprovalId] = useState<string | null>(null);
  const [selectedRiskId, setSelectedRiskId] = useState<string | null>(null);

  const [taskFilter, setTaskFilter] = useState<TaskFilter>('all');
  const [taskQuery, setTaskQuery] = useState('');
  const [taskAreaFilter, setTaskAreaFilter] = useState('all');
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>('pending');

  const reviewApproval = useMemo(
    () => state.approvals.find((a) => a.id === reviewApprovalId) ?? null,
    [state.approvals, reviewApprovalId]
  );

  const selectedRisk: RiskItem | null = useMemo(
    () => state.risks.find((r) => r.id === selectedRiskId) ?? null,
    [state.risks, selectedRiskId]
  );

  const openAddTaskModal = () => {
    setEditingTaskId(null);
    setTaskForm(EMPTY_TASK_FORM);
    setTaskModalOpen(true);
  };

  const openEditTaskModal = (task: TaskItem) => {
    setEditingTaskId(task.id);
    setTaskForm({
      title: task.title,
      area: task.area,
      owner: task.owner,
      due: task.due,
      status: task.status,
    });
    setTaskModalOpen(true);
  };

  // Keyboard shortcuts: N = add task, / = focus task search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (isEditable || e.metaKey || e.ctrlKey || e.altKey || taskModalOpen || reviewApprovalId || selectedRiskId) {
        return;
      }
      if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        openAddTaskModal();
      } else if (e.key === '/') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [taskModalOpen, reviewApprovalId, selectedRiskId]);

  // Auto-clear undo banner after 8 seconds
  useEffect(() => {
    if (!lastDeletedTask) return;
    const timer = window.setTimeout(() => setLastDeletedTask(null), 8000);
    return () => window.clearTimeout(timer);
  }, [lastDeletedTask]);

  useEffect(() => {
    if (!lastApprovedItem) return;
    const timer = window.setTimeout(() => setLastApprovedItem(null), 8000);
    return () => window.clearTimeout(timer);
  }, [lastApprovedItem]);

  const handleApproveItem = async (item: ApprovalItem) => {
    if (!activeFestId || mutating) return;
    setMutating(true);
    try {
      const res = await approveApprovalApi(activeFestId, item.id);
      syncApprovals(res.approvals);
      setLastApprovedItem({
        id: item.id,
        title: item.title,
        previousStatus: item.status,
      });
      showToast('Approval confirmed.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to approve item.', 'red');
    } finally {
      setMutating(false);
    }
  };

  const handleUpdateApprovalStatus = async (id: string, status: ApprovalItem['status']) => {
    if (!activeFestId || mutating) return;
    setMutating(true);
    try {
      const res = await updateApprovalStatusApi(activeFestId, id, status);
      syncApprovals(res.approvals);
      showToast(
        status === 'Approved' ? 'Approval confirmed.' : `Approval moved to ${status}.`,
        status === 'Approved' ? 'green' : status === 'Overdue' ? 'red' : 'amber'
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update approval.', 'red');
    } finally {
      setMutating(false);
    }
  };

  const handleUndoApprove = async () => {
    if (!lastApprovedItem) return;
    await handleUpdateApprovalStatus(lastApprovedItem.id, lastApprovedItem.previousStatus);
    setLastApprovedItem(null);
  };

  const handleApproveReadyAll = async () => {
    if (!activeFestId || mutating || approvalMetrics.readyItems.length === 0) return;
    setMutating(true);
    try {
      let latest = state.approvals;
      for (const item of approvalMetrics.readyItems) {
        const res = await approveApprovalApi(activeFestId, item.id);
        latest = res.approvals;
      }
      syncApprovals(latest);
      showToast('Ready approvals confirmed.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to approve ready items.', 'red');
    } finally {
      setMutating(false);
    }
  };

  const budgetMetrics = useMemo(() => {
    const items = state.budgetItems
      .map((item) => {
        const planned = item.amounts[state.activePlan];
        return {
          id: item.id,
          category: item.category,
          planned,
          paid: item.paid,
          pct: planned > 0 ? Math.min(100, (item.paid / planned) * 100) : 0,
        };
      })
      .sort((a, b) => b.planned - a.planned);

    const totalBudget = items.reduce((sum, item) => sum + item.planned, 0);
    const totalPaid = items.reduce((sum, item) => sum + item.paid, 0);
    const remaining = Math.max(0, totalBudget - totalPaid);
    const paidPct = totalBudget > 0 ? (totalPaid / totalBudget) * 100 : 0;

    return { items, totalBudget, totalPaid, remaining, paidPct };
  }, [state.budgetItems, state.activePlan]);

  // Live cross-module alerts
  const alerts = useMemo(() => {
    const problemVenues = state.mapVenues.filter((v) => v.status === 'Problem');
    const clashSlots = state.scheduleSlots.filter((s) => s.clash);
    const overdueVendors = state.vendors.filter((v) => v.status === 'Overdue');
    const shortShifts = state.shifts.filter((s) => s.assigned < s.required);

    const list: { id: string; label: string; detail: string; to: string; icon: typeof MapPin }[] = [];

    if (problemVenues.length > 0) {
      list.push({
        id: 'venues',
        label: `${problemVenues.length} venue ${problemVenues.length === 1 ? 'problem' : 'problems'}`,
        detail: problemVenues[0].name,
        to: '/campus-map',
        icon: MapPin,
      });
    }
    if (clashSlots.length > 0) {
      list.push({
        id: 'clashes',
        label: `${clashSlots.length} schedule ${clashSlots.length === 1 ? 'clash' : 'clashes'}`,
        detail: clashSlots[0].title.replace(/^Clash:\s*/i, ''),
        to: '/schedule',
        icon: CalendarClock,
      });
    }
    if (overdueVendors.length > 0) {
      list.push({
        id: 'vendors',
        label: `${overdueVendors.length} overdue ${overdueVendors.length === 1 ? 'vendor' : 'vendors'}`,
        detail: overdueVendors[0].name,
        to: '/vendors',
        icon: Store,
      });
    }
    if (shortShifts.length > 0) {
      const gap = shortShifts.reduce((sum, s) => sum + (s.required - s.assigned), 0);
      list.push({
        id: 'shifts',
        label: `${shortShifts.length} understaffed ${shortShifts.length === 1 ? 'shift' : 'shifts'}`,
        detail: `${gap} volunteers needed`,
        to: '/volunteers',
        icon: Users,
      });
    }

    return list;
  }, [state.mapVenues, state.scheduleSlots, state.vendors, state.shifts]);

  const availableAreas = useMemo(
    () => Array.from(new Set([...DEFAULT_AREAS, ...state.tasks.map((t) => t.area)])).sort(),
    [state.tasks]
  );

  const daysLeft = daysUntilFest(state.festDetails.startDate);
  const formattedStartDate = formatShortDate(state.festDetails.startDate);

  const taskMetrics = useMemo(() => {
    const counts = {
      total: state.tasks.length,
      open: 0,
      overdue: 0,
      dueToday: 0,
      inProgress: 0,
      onTrack: 0,
      done: 0,
    };

    for (const task of state.tasks) {
      if (task.status === 'Done') {
        counts.done += 1;
      } else {
        counts.open += 1;
      }
      if (task.status === 'Overdue') counts.overdue += 1;
      if (task.status === 'Due today') counts.dueToday += 1;
      if (task.status === 'In progress') counts.inProgress += 1;
      if (task.status === 'On track') counts.onTrack += 1;
    }

    const sorted = [...state.tasks].sort((a, b) => {
      const orderDiff = TASK_SORT_ORDER[a.status] - TASK_SORT_ORDER[b.status];
      return orderDiff !== 0 ? orderDiff : a.title.localeCompare(b.title);
    });

    const q = taskQuery.trim().toLowerCase();
    const filtered = sorted.filter((task) => {
      if (taskFilter === 'open' && task.status === 'Done') return false;
      if (taskFilter === 'overdue' && task.status !== 'Overdue') return false;
      if (taskFilter === 'done' && task.status !== 'Done') return false;
      if (taskAreaFilter !== 'all' && task.area !== taskAreaFilter) return false;
      if (
        q &&
        !task.title.toLowerCase().includes(q) &&
        !task.owner.toLowerCase().includes(q) &&
        !task.area.toLowerCase().includes(q) &&
        !task.due.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    return { counts, filtered };
  }, [state.tasks, taskFilter, taskQuery, taskAreaFilter]);

  const hasActiveTaskFilters =
    taskFilter !== 'all' || taskAreaFilter !== 'all' || taskQuery.trim().length > 0;

  const resetTaskFilters = () => {
    setTaskFilter('all');
    setTaskAreaFilter('all');
    setTaskQuery('');
  };

  const approvalMetrics = useMemo(() => {
    const pending = state.approvals.filter((a) => a.status !== 'Approved');
    const overdueCount = pending.filter((a) => a.status === 'Overdue').length;
    const readyItems = pending.filter((a) => a.status === 'Ready');
    const statusOrder: Record<ApprovalItem['status'], number> = {
      Overdue: 0,
      Waiting: 1,
      Ready: 2,
      Approved: 3,
    };
    const list = (approvalFilter === 'pending' ? pending : [...state.approvals]).sort(
      (a, b) => statusOrder[a.status] - statusOrder[b.status]
    );
    return { pendingCount: pending.length, overdueCount, readyItems, list };
  }, [state.approvals, approvalFilter]);

  const riskMetrics = useMemo(() => {
    const activeRisks = state.risks
      .filter((r) => r.status !== 'Mitigated')
      .sort((a, b) => b.likelihood * b.impact - a.likelihood * a.impact);
    const mitigatedCount = state.risks.length - activeRisks.length;

    let high = 0;
    let medium = 0;
    let low = 0;

    for (const r of activeRisks) {
      const severity = riskSeverity(r.likelihood * r.impact).label;
      if (severity === 'High') high += 1;
      else if (severity === 'Medium') medium += 1;
      else low += 1;
    }

    return {
      activeRisks,
      topThree: activeRisks.slice(0, 3),
      high,
      medium,
      low,
      mitigatedCount,
      total: state.risks.length,
    };
  }, [state.risks]);

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFestId || mutating) return;
    const title = taskForm.title.trim();
    if (!title) return;
    const payload = {
      ...taskForm,
      title,
      owner: taskForm.owner.trim() || 'Unassigned',
      due: taskForm.due.trim() || 'TBD',
    };

    setMutating(true);
    try {
      if (editingTaskId) {
        const res = await updateTaskApi(activeFestId, editingTaskId, payload);
        syncTasks(res.tasks);
        showToast('Task updated.', 'green');
      } else {
        const res = await createTaskApi(activeFestId, payload);
        syncTasks(res.tasks);
        showToast('Task added.', 'green');
      }
      setTaskModalOpen(false);
      setEditingTaskId(null);
      setTaskForm(EMPTY_TASK_FORM);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to save task.', 'red');
    } finally {
      setMutating(false);
    }
  };

  const handleToggleTaskDone = async (taskId: string) => {
    if (!activeFestId || mutating) return;
    setMutating(true);
    try {
      const res = await toggleTaskDoneApi(activeFestId, taskId);
      syncTasks(res.tasks);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update task.', 'red');
    } finally {
      setMutating(false);
    }
  };

  const handleInlineTaskStatus = async (taskId: string, status: TaskItem['status']) => {
    if (!activeFestId || mutating) return;
    setMutating(true);
    try {
      const res = await updateTaskApi(activeFestId, taskId, { status });
      syncTasks(res.tasks);
      showToast('Task updated.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update status.', 'red');
    } finally {
      setMutating(false);
    }
  };

  const handleDeleteTask = async (task: TaskItem) => {
    if (!activeFestId || mutating) return;
    setMutating(true);
    try {
      const res = await deleteTaskApi(activeFestId, task.id);
      syncTasks(res.tasks);
      setLastDeletedTask(task);
      showToast('Task deleted.', 'neutral');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to delete task.', 'red');
    } finally {
      setMutating(false);
    }
  };

  const handleUndoDelete = async () => {
    if (!activeFestId || !lastDeletedTask || mutating) return;
    setMutating(true);
    try {
      const res = await createTaskApi(activeFestId, {
        title: lastDeletedTask.title,
        area: lastDeletedTask.area,
        owner: lastDeletedTask.owner,
        due: lastDeletedTask.due,
        status: lastDeletedTask.status,
      });
      syncTasks(res.tasks);
      setLastDeletedTask(null);
      showToast('Task restored.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to restore task.', 'red');
    } finally {
      setMutating(false);
    }
  };

  const scrollToApprovals = () => {
    setApprovalFilter('pending');
    document.getElementById('pending-approvals')?.scrollIntoView({ behavior: 'smooth' });
  };

  const maxCategoryPlanned = Math.max(1, ...budgetMetrics.items.map((i) => i.planned));

  return (
    <AppShell
      title="Admin dashboard"
      headerRight={
        <>
          <Link
            to="/budget"
            className="hidden rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] px-2.5 py-1 text-[12px] font-medium text-[#4B5563] hover:border-[#D1D5DB] hover:text-[#111827] sm:inline-flex"
            title="Switch active budget plan"
          >
            Plan: {PLAN_LABELS[state.activePlan]}
          </Link>
          <span className="hidden text-[13px] text-[#6B7280] tabular-nums md:inline">
            {APP_TODAY_LABEL}
          </span>
          <button
            type="button"
            disabled={!activeFestId}
            onClick={openAddTaskModal}
            className="inline-flex h-9 items-center gap-2 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-50"
            title="Add task (shortcut: N)"
          >
            <span>Add task</span>
            <kbd className="hidden rounded border border-white/25 bg-white/15 px-1.5 py-0.5 text-[10px] font-medium leading-none sm:inline">
              N
            </kbd>
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {!activeFestId && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#C7D2FE] bg-[#EEF2FF] px-4 py-3 text-[13px]">
            <div>
              <strong className="font-semibold text-[#111827]">No fest created yet.</strong>{' '}
              <span className="text-[#4B5563]">
                Start Fest Setup to configure your dates, budget, and venues.
              </span>
            </div>
            <Link
              to="/setup/details"
              className="inline-flex h-9 items-center rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Start setup
            </Link>
          </section>
        )}

        {/* Live Cross-Module Attention Strip */}
        {alerts.length > 0 && (
          <section
            aria-label="Items needing attention across FestPilot"
            className="flex flex-wrap items-center gap-2 rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] px-3.5 py-2.5"
          >
            <span className="mr-1 inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#92400E]">
              <AlertTriangle className="h-3.5 w-3.5" />
              Needs attention
            </span>
            {alerts.map((alert) => {
              const Icon = alert.icon;
              return (
                <Link
                  key={alert.id}
                  to={alert.to}
                  className="inline-flex items-center gap-1.5 rounded-[6px] border border-[#FCD34D] bg-white px-2.5 py-1 text-[12px] text-[#111827] transition-colors hover:border-[#D97706] hover:bg-[#FEF3C7]/40"
                >
                  <Icon className="h-3.5 w-3.5 text-[#B45309]" />
                  <span className="font-medium tabular-nums">{alert.label}</span>
                  <span className="hidden text-[#6B7280] sm:inline">· {alert.detail}</span>
                  <ArrowUpRight className="h-3 w-3 text-[#9CA3AF]" />
                </Link>
              );
            })}
          </section>
        )}

        {/* 4 Interactive KPI Summary Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Link
            to="/budget"
            className="group rounded-[6px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#D1D5DB]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[12px] font-medium text-[#6B7280]">
                <Wallet className="h-3.5 w-3.5" />
                Budget used
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#9CA3AF] transition-colors group-hover:text-[#1F4FD8]" />
            </div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
              {formatINR(budgetMetrics.totalPaid)}
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
              of {formatINR(budgetMetrics.totalBudget)} ({budgetMetrics.paidPct.toFixed(1)}% paid)
            </div>
            <div className="mt-3 h-1.5 w-full overflow-hidden rounded-[3px] bg-[#E5E7EB]">
              <div
                className="h-full bg-[#1F4FD8] transition-all"
                style={{ width: `${Math.min(100, budgetMetrics.paidPct)}%` }}
              />
            </div>
          </Link>

          <Link
            to="/schedule"
            className="group rounded-[6px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#D1D5DB]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-[12px] font-medium text-[#6B7280]">
                <CalendarClock className="h-3.5 w-3.5" />
                Days left
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#9CA3AF] transition-colors group-hover:text-[#1F4FD8]" />
            </div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
              {daysLeft}
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
              Fest starts {formattedStartDate}
            </div>
            <div className="mt-3 flex items-center gap-1.5 text-[11px] font-medium text-[#4B5563]">
              <span className="truncate">{state.festDetails.name}</span>
              <span className="text-[#D1D5DB]">·</span>
              <span className="whitespace-nowrap">{state.festDetails.type}</span>
            </div>
          </Link>

          <button
            type="button"
            onClick={scrollToApprovals}
            className="group rounded-[6px] border border-[#E5E7EB] bg-white p-4 text-left transition-colors hover:border-[#D1D5DB]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium text-[#6B7280]">
                <ClipboardCheck className="h-3.5 w-3.5" />
                Pending approvals
              </span>
              <StatusBadge
                label={
                  approvalMetrics.overdueCount > 0
                    ? 'Overdue'
                    : approvalMetrics.pendingCount > 0
                      ? 'Action needed'
                      : 'Clear'
                }
                tone={
                  approvalMetrics.overdueCount > 0
                    ? 'red'
                    : approvalMetrics.pendingCount > 0
                      ? 'amber'
                      : 'green'
                }
              />
            </div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
              {approvalMetrics.pendingCount}
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
              {approvalMetrics.overdueCount} overdue ·{' '}
              {state.approvals.length - approvalMetrics.pendingCount} approved
            </div>
          </button>

          <Link
            to="/risks"
            className="group rounded-[6px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#D1D5DB]"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 whitespace-nowrap text-[12px] font-medium text-[#6B7280]">
                <AlertTriangle className="h-3.5 w-3.5" />
                Open risks
              </span>
              <StatusBadge
                label={
                  riskMetrics.high > 0
                    ? 'Needs review'
                    : riskMetrics.activeRisks.length > 0
                      ? 'Watch'
                      : 'Clear'
                }
                tone={
                  riskMetrics.high > 0
                    ? 'red'
                    : riskMetrics.activeRisks.length > 0
                      ? 'amber'
                      : 'green'
                }
              />
            </div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
              {riskMetrics.high} high
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
              {riskMetrics.activeRisks.length} active · {riskMetrics.mitigatedCount} mitigated
            </div>
          </Link>
        </section>

        {/* Visual Overview Row */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Budget breakdown bar chart */}
          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4 xl:col-span-5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[14px] font-semibold text-[#111827]">Budget breakdown</h2>
                <p className="text-[12px] text-[#6B7280] tabular-nums">
                  {PLAN_LABELS[state.activePlan]} plan · {formatINR(budgetMetrics.remaining)}{' '}
                  remaining
                </p>
              </div>
              <Link
                to="/budget"
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1F4FD8] hover:underline"
              >
                Open budget
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-3 space-y-1">
              {budgetMetrics.items.map((item) => {
                const trackWidthPct = (item.planned / maxCategoryPlanned) * 100;
                return (
                  <Link
                    key={item.id}
                    to="/budget"
                    className="block rounded-[4px] px-1.5 py-1 transition-colors hover:bg-[#F7F8FA]"
                    title={`${item.category}: ${formatINR(item.paid)} paid of ${formatINR(item.planned)} (${Math.round(item.pct)}%)`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="truncate font-medium text-[#374151]">{item.category}</span>
                      <span className="shrink-0 text-[#6B7280] tabular-nums">
                        <span className="font-medium text-[#111827]">{formatINR(item.paid)}</span> /{' '}
                        {formatINR(item.planned)}
                      </span>
                    </div>
                    <div className="mt-1 h-2 w-full rounded-[3px] bg-[#F3F4F6]">
                      <div
                        className="h-2 overflow-hidden rounded-[3px] bg-[#DBEAFE]"
                        style={{ width: `${Math.max(4, trackWidthPct)}%` }}
                      >
                        <div
                          className="h-full rounded-[3px] bg-[#1F4FD8] transition-all"
                          style={{ width: `${item.pct}%` }}
                        />
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>

            <div className="mt-3 flex items-center gap-4 border-t border-[#E5E7EB] pt-2.5 text-[11px] text-[#6B7280]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-[#1F4FD8]" />
                Paid
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-[2px] bg-[#DBEAFE]" />
                Allocated (unpaid)
              </span>
            </div>
          </div>

          {/* Task completion mini donut */}
          <div className="flex flex-col rounded-[6px] border border-[#E5E7EB] bg-white p-4 xl:col-span-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[#111827]">Task progress</h2>
              <span className="text-[12px] text-[#6B7280] tabular-nums">
                {taskMetrics.counts.done}/{taskMetrics.counts.total}
              </span>
            </div>

            <div className="mt-4 flex flex-1 items-center gap-4">
              <TaskDonut counts={taskMetrics.counts} total={taskMetrics.counts.total} />
              <div className="flex-1 space-y-1.5 text-[12px]">
                {[
                  {
                    label: 'Overdue',
                    value: taskMetrics.counts.overdue,
                    color: 'bg-[#DC2626]',
                    filter: 'overdue' as TaskFilter,
                  },
                  {
                    label: 'Due today',
                    value: taskMetrics.counts.dueToday,
                    color: 'bg-[#D97706]',
                    filter: 'open' as TaskFilter,
                  },
                  {
                    label: 'In progress',
                    value: taskMetrics.counts.inProgress,
                    color: 'bg-[#1F4FD8]',
                    filter: 'open' as TaskFilter,
                  },
                  {
                    label: 'On track',
                    value: taskMetrics.counts.onTrack,
                    color: 'bg-[#22C55E]',
                    filter: 'open' as TaskFilter,
                  },
                  {
                    label: 'Done',
                    value: taskMetrics.counts.done,
                    color: 'bg-[#16A34A]',
                    filter: 'done' as TaskFilter,
                  },
                ].map((row) => (
                  <button
                    key={row.label}
                    type="button"
                    onClick={() => setTaskFilter(row.filter)}
                    className="flex w-full items-center justify-between rounded-[4px] px-1.5 py-0.5 text-left hover:bg-[#F7F8FA]"
                    title={`Filter tasks: ${row.label}`}
                  >
                    <span className="flex items-center gap-1.5 text-[#4B5563]">
                      <span className={`h-2 w-2 rounded-full ${row.color}`} />
                      {row.label}
                    </span>
                    <span className="font-medium text-[#111827] tabular-nums">{row.value}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Clean visual Risk overview chart card */}
          <div className="flex flex-col rounded-[6px] border border-[#E5E7EB] bg-white p-4 xl:col-span-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[#111827]">Risk map</h2>
              <Link
                to="/risks"
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1F4FD8] hover:underline"
              >
                See all
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-2.5 flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span className="text-[26px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
                  {riskMetrics.activeRisks.length}
                </span>
                <span className="text-[13px] text-[#4B5563]">
                  active {riskMetrics.activeRisks.length === 1 ? 'risk' : 'risks'}
                </span>
              </div>
              <StatusBadge
                label={
                  riskMetrics.high > 0
                    ? `${riskMetrics.high} urgent`
                    : riskMetrics.activeRisks.length > 0
                      ? 'Watching'
                      : 'All clear'
                }
                tone={
                  riskMetrics.high > 0
                    ? 'red'
                    : riskMetrics.activeRisks.length > 0
                      ? 'amber'
                      : 'green'
                }
              />
            </div>

            <div className="mt-4 flex flex-1 flex-col justify-center space-y-3">
              {[
                {
                  label: 'Urgent',
                  note: 'Needs action now',
                  count: riskMetrics.high,
                  bar: 'bg-[#DC2626]',
                  track: 'bg-[#FEE2E2]',
                  countColor: 'text-[#B91C1C]',
                },
                {
                  label: 'Watch',
                  note: 'Check regularly',
                  count: riskMetrics.medium,
                  bar: 'bg-[#D97706]',
                  track: 'bg-[#FEF3C7]',
                  countColor: 'text-[#92400E]',
                },
                {
                  label: 'Low',
                  note: 'Minor issue',
                  count: riskMetrics.low,
                  bar: 'bg-[#16A34A]',
                  track: 'bg-[#DCFCE7]',
                  countColor: 'text-[#166534]',
                },
                {
                  label: 'Fixed',
                  note: 'Taken care of',
                  count: riskMetrics.mitigatedCount,
                  bar: 'bg-[#64748B]',
                  track: 'bg-[#F1F5F9]',
                  countColor: 'text-[#334155]',
                },
              ].map((row) => {
                const widthPct =
                  riskMetrics.total > 0 && row.count > 0
                    ? Math.max(8, Math.round((row.count / riskMetrics.total) * 100))
                    : 0;
                return (
                  <Link
                    key={row.label}
                    to="/risks"
                    className="group block rounded-[6px] px-1.5 py-1 transition-colors hover:bg-[#F7F8FA]"
                    title={`${row.label}: ${row.count} of ${riskMetrics.total} risks`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[13px]">
                      <span className="flex items-baseline gap-2">
                        <span className="font-medium text-[#111827]">{row.label}</span>
                        <span className="text-[12px] text-[#6B7280]">{row.note}</span>
                      </span>
                      <span className={`font-semibold tabular-nums ${row.countColor}`}>
                        {row.count}
                      </span>
                    </div>
                    <div className={`mt-1.5 h-2.5 w-full overflow-hidden rounded-full ${row.track}`}>
                      <div
                        className={`h-full rounded-full transition-all ${row.bar}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </Link>
                );
              })}
            </div>

            <p className="mt-3 border-t border-[#E5E7EB] pt-2.5 text-[12px] text-[#6B7280] tabular-nums">
              {riskMetrics.total} total risks tracked · Click a bar to manage
            </p>
          </div>
        </section>

        {/* Two-column operational grid */}
        <section className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-2">
          {/* Today's urgent tasks */}
          <div className="flex flex-col overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
            <div className="flex flex-col justify-between gap-2.5 border-b border-[#E5E7EB] px-4 py-3 xl:min-h-[92px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-[14px] font-semibold text-[#111827]">
                    Today&apos;s urgent tasks
                  </h2>
                  <span className="text-[12px] text-[#6B7280] tabular-nums">
                    {taskMetrics.counts.open} open
                  </span>
                </div>

                <div
                  className="inline-flex rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-0.5 text-[12px]"
                  role="tablist"
                  aria-label="Filter tasks"
                >
                  {(
                    [
                      { id: 'all', label: `All (${taskMetrics.counts.total})` },
                      { id: 'open', label: `Open (${taskMetrics.counts.open})` },
                      { id: 'overdue', label: `Overdue (${taskMetrics.counts.overdue})` },
                      { id: 'done', label: `Done (${taskMetrics.counts.done})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={taskFilter === tab.id}
                      onClick={() => setTaskFilter(tab.id)}
                      className={`rounded-[4px] px-2 py-1 font-medium transition-colors tabular-nums ${
                        taskFilter === tab.id
                          ? 'bg-white text-[#111827] shadow-xs'
                          : 'text-[#6B7280] hover:text-[#111827]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Search & area filter bar */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[180px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={taskQuery}
                    onChange={(e) => setTaskQuery(e.target.value)}
                    placeholder="Search task, person, or team..."
                    aria-label="Search tasks"
                    className="h-8 w-full rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] pl-8 pr-2.5 text-[12px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#1F4FD8] focus:bg-white focus:outline-none"
                  />
                </div>
                <select
                  value={taskAreaFilter}
                  onChange={(e) => setTaskAreaFilter(e.target.value)}
                  aria-label="Filter tasks by area"
                  className="h-8 rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] px-2.5 text-[12px] text-[#374151] focus:border-[#1F4FD8] focus:bg-white focus:outline-none"
                >
                  <option value="all">All teams</option>
                  {availableAreas.map((area) => (
                    <option key={area} value={area}>
                      {area}
                    </option>
                  ))}
                </select>
                {hasActiveTaskFilters && (
                  <button
                    type="button"
                    onClick={resetTaskFilters}
                    className="inline-flex h-8 items-center gap-1 rounded-[6px] px-2 text-[12px] font-medium text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Inline Undo Bar on Task Delete */}
            {lastDeletedTask && (
              <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#EEF2FF] px-4 py-2 text-[12px]">
                <span className="truncate text-[#111827]">
                  Deleted <span className="font-semibold">{lastDeletedTask.title}</span>
                </span>
                <div className="flex shrink-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleUndoDelete()}
                    className="inline-flex items-center gap-1 font-semibold text-[#1F4FD8] hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastDeletedTask(null)}
                    aria-label="Dismiss undo notice"
                    className="text-[#4B5563] hover:text-[#111827]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {opsLoading ? (
              <div className="flex-1 py-10 text-center text-[13px] text-[#6B7280]">
                Loading tasks…
              </div>
            ) : opsError ? (
              <div className="m-4 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-4">
                <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{opsError}</span>
                </div>
                {activeFestId && (
                  <button
                    type="button"
                    onClick={() => void loadTasksAndSchedule(activeFestId)}
                    className="mt-3 h-8 rounded-[6px] bg-[#1F4FD8] px-3 text-[12px] font-medium text-white hover:bg-[#1A42B8]"
                  >
                    Retry
                  </button>
                )}
              </div>
            ) : taskMetrics.filtered.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
                <CheckCircle2 className="h-6 w-6 text-[#16A34A]" />
                <p className="mt-2 text-[13px] font-medium text-[#111827]">
                  No tasks match your current filters
                </p>
                <div className="mt-1.5 flex items-center gap-3 text-[12px] font-medium">
                  {hasActiveTaskFilters && (
                    <button
                      type="button"
                      onClick={resetTaskFilters}
                      className="text-[#1F4FD8] hover:underline"
                    >
                      Clear filters
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={openAddTaskModal}
                    className="text-[#4B5563] hover:text-[#111827] hover:underline"
                  >
                    Add new task
                  </button>
                </div>
              </div>
            ) : (
              <ul className="flex-1 divide-y divide-[#E5E7EB]">
                {taskMetrics.filtered.map((task) => {
                  const done = task.status === 'Done';
                  return (
                    <li
                      key={task.id}
                      className="flex items-start gap-3 px-4 py-3 transition-colors hover:bg-[#F7F8FA]"
                    >
                      <input
                        type="checkbox"
                        id={`task-done-${task.id}`}
                        checked={done}
                        disabled={mutating}
                        onChange={() => void handleToggleTaskDone(task.id)}
                        aria-label={`Mark "${task.title}" as ${done ? 'in progress' : 'done'}`}
                        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded border-[#D1D5DB] accent-[#1F4FD8] focus:ring-2 focus:ring-[#1F4FD8]/30"
                      />

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openEditTaskModal(task)}
                            className={`text-left text-[13px] font-semibold leading-5 hover:text-[#1F4FD8] hover:underline ${
                              done ? 'text-[#6B7280] line-through' : 'text-[#111827]'
                            }`}
                            title="Click to edit task"
                          >
                            {task.title}
                          </button>
                          <span className="shrink-0 text-[12px] text-[#6B7280]">{task.area}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                          <span className={`inline-flex items-center gap-1 tabular-nums ${taskDueClasses(task.status)}`}>
                            <Clock className="h-3.5 w-3.5 shrink-0" />
                            Due: {task.due}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[#4B5563]">
                            <User className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" />
                            {task.owner}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <select
                            id={`task-status-${task.id}`}
                            value={task.status}
                            disabled={mutating}
                            onChange={(e) =>
                              void handleInlineTaskStatus(
                                task.id,
                                e.target.value as TaskItem['status']
                              )
                            }
                            aria-label={`Change status for "${task.title}"`}
                            className={`h-7 rounded-[6px] border pl-2 text-[12px] font-medium focus:outline-none ${taskSelectClasses(task.status)}`}
                          >
                            {TASK_STATUS_OPTIONS.map((opt) => (
                              <option key={opt} value={opt} className="bg-white text-[#111827]">
                                {opt}
                              </option>
                            ))}
                          </select>

                          <div className="flex items-center gap-2 text-[12px] font-medium">
                            <button
                              type="button"
                              onClick={() => openEditTaskModal(task)}
                              className="inline-flex h-7 items-center gap-1 rounded-[5px] px-2 text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
                            >
                              <Pencil className="h-3 w-3" />
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={mutating}
                              onClick={() => void handleDeleteTask(task)}
                              className="inline-flex h-7 items-center gap-1 rounded-[5px] px-2 text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" />
                              Delete
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Pending approvals */}
          <div
            id="pending-approvals"
            className="flex scroll-mt-20 flex-col overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white"
          >
            <div className="flex flex-col justify-between gap-2.5 border-b border-[#E5E7EB] px-4 py-3 xl:min-h-[92px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="text-[14px] font-semibold text-[#111827]">Pending approvals</h2>
                  <span className="text-[12px] text-[#6B7280] tabular-nums">
                    {approvalMetrics.pendingCount} pending
                  </span>
                </div>
                <div
                  className="inline-flex rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] p-0.5 text-[12px]"
                  role="tablist"
                  aria-label="Filter approvals"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={approvalFilter === 'pending'}
                    onClick={() => setApprovalFilter('pending')}
                    className={`rounded-[4px] px-2 py-1 font-medium transition-colors tabular-nums ${
                      approvalFilter === 'pending'
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    Pending ({approvalMetrics.pendingCount})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={approvalFilter === 'all'}
                    onClick={() => setApprovalFilter('all')}
                    className={`rounded-[4px] px-2 py-1 font-medium transition-colors tabular-nums ${
                      approvalFilter === 'all'
                        ? 'bg-white text-[#111827] shadow-xs'
                        : 'text-[#6B7280] hover:text-[#111827]'
                    }`}
                  >
                    All ({state.approvals.length})
                  </button>
                </div>
              </div>

              {approvalMetrics.readyItems.length > 0 ? (
                <div className="flex h-8 items-center justify-between gap-2 rounded-[6px] border border-[#DBEAFE] bg-[#EFF6FF] px-2.5 text-[12px]">
                  <span className="truncate font-medium text-[#1E3A8A]">
                    {approvalMetrics.readyItems.length}{' '}
                    {approvalMetrics.readyItems.length === 1 ? 'item is' : 'items are'} ready to
                    approve
                  </span>
                  <button
                    type="button"
                    disabled={mutating}
                    onClick={() => void handleApproveReadyAll()}
                    className="inline-flex h-6 shrink-0 items-center gap-1 rounded-[4px] bg-[#1F4FD8] px-2 text-[11px] font-semibold text-white hover:bg-[#1A42B8] disabled:opacity-60"
                  >
                    <Check className="h-3 w-3" />
                    Approve ready
                  </button>
                </div>
              ) : (
                <div className="flex h-8 items-center rounded-[6px] border border-[#E5E7EB] bg-[#F7F8FA] px-2.5 text-[12px] text-[#4B5563] tabular-nums">
                  {approvalMetrics.overdueCount > 0
                    ? `${approvalMetrics.overdueCount} overdue · review items below`
                    : approvalMetrics.pendingCount > 0
                      ? `${approvalMetrics.pendingCount} awaiting your decision`
                      : 'All approvals are up to date'}
                </div>
              )}
            </div>

            {/* Inline Undo Bar on Approval */}
            {lastApprovedItem && (
              <div className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F0FDF4] px-4 py-2 text-[12px]">
                <span className="truncate text-[#166534]">
                  Approved <span className="font-semibold">{lastApprovedItem.title}</span>
                </span>
                <div className="flex shrink-0 items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleUndoApprove()}
                    className="inline-flex items-center gap-1 font-semibold text-[#1F4FD8] hover:underline"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Undo
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastApprovedItem(null)}
                    aria-label="Dismiss approval notice"
                    className="text-[#4B5563] hover:text-[#111827]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            {opsLoading ? (
              <div className="flex-1 py-10 text-center text-[13px] text-[#6B7280]">
                Loading approvals…
              </div>
            ) : opsError ? (
              <div className="m-4 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-4 text-[13px] text-[#B91C1C]">
                {opsError}
              </div>
            ) : approvalMetrics.list.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center px-4 py-10 text-center">
                <CheckCircle2 className="h-6 w-6 text-[#16A34A]" />
                <p className="mt-2 text-[13px] font-medium text-[#111827]">
                  All approvals are clear
                </p>
                <button
                  type="button"
                  onClick={() => setApprovalFilter('all')}
                  className="mt-1.5 text-[12px] font-medium text-[#1F4FD8] hover:underline"
                >
                  View approved history
                </button>
              </div>
            ) : (
              <ul className="flex-1 divide-y divide-[#E5E7EB]">
                {approvalMetrics.list.map((item) => (
                  <li key={item.id} className="space-y-1.5 px-4 py-3 transition-colors hover:bg-[#F7F8FA]">
                    <div className="flex items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => setReviewApprovalId(item.id)}
                        className="text-left text-[13px] font-semibold leading-5 text-[#111827] hover:text-[#1F4FD8] hover:underline"
                      >
                        {item.title}
                      </button>
                      <StatusBadge label={item.status} tone={approvalTone(item.status)} />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                      <span className="inline-flex items-center gap-1 text-[#4B5563]">
                        <User className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" />
                        {item.requester}
                      </span>
                      <span className="inline-flex items-center gap-1 font-medium text-[#111827] tabular-nums">
                        <Wallet className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" />
                        {item.amountOrType}
                      </span>
                    </div>

                    <p className="text-[12px] leading-5 text-[#6B7280]">{item.notes}</p>

                    <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[12px] font-medium">
                      {item.status !== 'Approved' ? (
                        <button
                          type="button"
                          disabled={mutating}
                          onClick={() => void handleApproveItem(item)}
                          className="inline-flex h-7 items-center gap-1 rounded-[5px] bg-[#1F4FD8] px-2.5 text-white hover:bg-[#1A42B8] disabled:opacity-60"
                        >
                          <Check className="h-3 w-3" />
                          Approve
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={mutating}
                          onClick={() => void handleUpdateApprovalStatus(item.id, 'Waiting')}
                          className="inline-flex h-7 items-center gap-1 rounded-[5px] border border-[#E5E7EB] bg-white px-2.5 text-[#374151] hover:bg-[#F3F4F6] disabled:opacity-60"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Undo
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setReviewApprovalId(item.id)}
                        className="inline-flex h-7 items-center rounded-[5px] border border-[#E5E7EB] bg-white px-2.5 text-[#374151] hover:bg-[#F3F4F6]"
                      >
                        Details
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Top 3 active risks */}
        <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
            <div className="flex items-center gap-2">
              <h2 className="text-[14px] font-semibold text-[#111827]">Top 3 active risks</h2>
              <span className="text-[12px] text-[#6B7280] tabular-nums">
                {riskMetrics.activeRisks.length} active · {riskMetrics.mitigatedCount} mitigated
              </span>
            </div>
            <Link
              to="/risks"
              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1F4FD8] hover:underline"
            >
              View all risks
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="overflow-x-auto">
            {riskMetrics.topThree.length === 0 ? (
              <div className="px-4 py-8 text-center text-[13px] text-[#6B7280]">
                No active risks remaining. All tracked risks are mitigated.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                    <th className="px-4 py-2.5">Risk</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Score</th>
                    <th className="px-3 py-2.5">Likelihood</th>
                    <th className="px-3 py-2.5">Impact</th>
                    <th className="px-3 py-2.5">Owner</th>
                    <th className="px-3 py-2.5">Warning sign</th>
                    <th className="px-3 py-2.5">Action plan</th>
                    <th className="px-4 py-2.5 text-right">Severity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {riskMetrics.topThree.map((risk) => {
                    const score = risk.likelihood * risk.impact;
                    const severity = riskSeverity(score);
                    return (
                      <tr
                        key={risk.id}
                        onClick={() => setSelectedRiskId(risk.id)}
                        className="cursor-pointer hover:bg-[#F7F8FA]"
                        title="Click to update risk status"
                      >
                        <td className="px-4 py-3 font-medium text-[#111827]">{risk.title}</td>
                        <td className="px-3 py-3 whitespace-nowrap font-medium text-[#111827] tabular-nums">
                          {score} / 25
                        </td>
                        <td className="px-3 py-3 text-[#4B5563]">{levelLabel(risk.likelihood)}</td>
                        <td className="px-3 py-3 text-[#4B5563]">{levelLabel(risk.impact)}</td>
                        <td className="px-3 py-3 text-[#4B5563]">{risk.owner}</td>
                        <td className="px-3 py-3 text-[#4B5563]">{risk.warningSign}</td>
                        <td className="px-3 py-3 text-[#4B5563]">{risk.actionPlan}</td>
                        <td className="px-4 py-3 text-right">
                          <StatusBadge label={severity.label} tone={severity.tone} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </div>

      {/* Add / Edit Task Modal */}
      <Modal
        open={taskModalOpen}
        title={editingTaskId ? 'Edit task' : 'Add urgent task'}
        onClose={() => {
          setTaskModalOpen(false);
          setEditingTaskId(null);
        }}
        footer={
          <>
            <button
              type="button"
              onClick={() => {
                setTaskModalOpen(false);
                setEditingTaskId(null);
              }}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="task-form"
              disabled={mutating}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              {mutating ? 'Saving…' : editingTaskId ? 'Save changes' : 'Add task'}
            </button>
          </>
        }
      >
        <form id="task-form" onSubmit={(e) => void handleSaveTask(e)} className="space-y-3">
          <div>
            <label htmlFor="task-title" className="block text-[13px] font-medium text-[#111827]">
              Task
            </label>
            <input
              id="task-title"
              autoFocus
              required
              placeholder="e.g. Confirm Gate 3 barricade drop-off"
              value={taskForm.title}
              onChange={(e) => setTaskForm({ ...taskForm, title: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] focus:border-[#1F4FD8] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-area" className="block text-[13px] font-medium text-[#111827]">
                Area
              </label>
              <select
                id="task-area"
                value={taskForm.area}
                onChange={(e) => setTaskForm({ ...taskForm, area: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                {availableAreas.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-owner" className="block text-[13px] font-medium text-[#111827]">
                Owner
              </label>
              <input
                id="task-owner"
                value={taskForm.owner}
                onChange={(e) => setTaskForm({ ...taskForm, owner: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-due" className="block text-[13px] font-medium text-[#111827]">
                Due
              </label>
              <input
                id="task-due"
                value={taskForm.due}
                onChange={(e) => setTaskForm({ ...taskForm, due: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
            <div>
              <label htmlFor="task-status" className="block text-[13px] font-medium text-[#111827]">
                Status
              </label>
              <select
                id="task-status"
                value={taskForm.status}
                onChange={(e) =>
                  setTaskForm({ ...taskForm, status: e.target.value as TaskItem['status'] })
                }
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                {TASK_STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </form>
      </Modal>

      {/* Review Approval Modal */}
      <Modal
        open={Boolean(reviewApproval)}
        title={reviewApproval?.title || ''}
        subtitle={
          reviewApproval
            ? `From ${reviewApproval.requester} · ${reviewApproval.amountOrType}`
            : undefined
        }
        onClose={() => setReviewApprovalId(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setReviewApprovalId(null)}
              className="h-10 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Close
            </button>
            {reviewApproval && reviewApproval.status !== 'Approved' && (
              <button
                type="button"
                disabled={mutating}
                onClick={() => {
                  void handleApproveItem(reviewApproval);
                  setReviewApprovalId(null);
                }}
                className="inline-flex h-10 items-center gap-1.5 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-semibold text-white hover:bg-[#1A42B8] disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                Approve now
              </button>
            )}
          </>
        }
      >
        {reviewApproval && (
          <div className="space-y-4 text-[14px]">
            <div className="flex items-center justify-between gap-2 rounded-[6px] border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-2.5">
              <span className="text-[13px] font-medium text-[#4B5563]">Current status</span>
              <StatusBadge
                label={reviewApproval.status}
                tone={approvalTone(reviewApproval.status)}
              />
            </div>
            <div>
              <span className="block text-[12px] font-medium text-[#4B5563]">Details</span>
              <p className="mt-1 leading-6 text-[#111827]">{reviewApproval.notes}</p>
            </div>
            <div className="border-t border-[#E5E7EB] pt-3.5">
              <span className="block text-[13px] font-medium text-[#374151]">Change status</span>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {APPROVAL_STATUS_OPTIONS.map((status) => (
                  <button
                    key={status}
                    type="button"
                    disabled={mutating}
                    onClick={() => void handleUpdateApprovalStatus(reviewApproval.id, status)}
                    className={`h-9 rounded-[6px] border px-3 text-[13px] font-medium transition-colors ${
                      reviewApproval.status === status
                        ? 'border-[#1F4FD8] bg-[#EEF2FF] text-[#1F4FD8]'
                        : 'border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Quick Risk Action Modal */}
      <Modal
        open={Boolean(selectedRisk)}
        title={selectedRisk?.title || ''}
        subtitle={
          selectedRisk
            ? `Owner: ${selectedRisk.owner} · Score ${selectedRisk.likelihood * selectedRisk.impact}/25`
            : undefined
        }
        onClose={() => setSelectedRiskId(null)}
        footer={
          <>
            <Link
              to="/risks"
              onClick={() => setSelectedRiskId(null)}
              className="mr-auto text-[13px] font-medium text-[#1F4FD8] hover:underline"
            >
              Open risk register
            </Link>
            <button
              type="button"
              onClick={() => setSelectedRiskId(null)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Done
            </button>
          </>
        }
      >
        {selectedRisk && (
          <div className="space-y-3 text-[13px]">
            <div className="flex items-center gap-2">
              <StatusBadge
                label={riskSeverity(selectedRisk.likelihood * selectedRisk.impact).label}
                tone={riskSeverity(selectedRisk.likelihood * selectedRisk.impact).tone}
              />
              <span className="text-[12px] text-[#6B7280]">
                Likelihood: {levelLabel(selectedRisk.likelihood)} · Impact:{' '}
                {levelLabel(selectedRisk.impact)}
              </span>
            </div>
            <div>
              <div className="text-[12px] font-medium text-[#6B7280]">Warning sign</div>
              <p className="mt-0.5 text-[#111827]">{selectedRisk.warningSign}</p>
            </div>
            <div>
              <div className="text-[12px] font-medium text-[#6B7280]">Action plan</div>
              <p className="mt-0.5 text-[#111827]">{selectedRisk.actionPlan}</p>
            </div>
            <div className="border-t border-[#E5E7EB] pt-3">
              <span className="block text-[12px] font-medium text-[#6B7280]">Update status</span>
              <div className="mt-2 flex gap-2">
                {(['Open', 'Watch', 'Mitigated'] as RiskStatus[]).map((status) => (
                  <button
                    key={status}
                    type="button"
                    onClick={() => {
                      updateRiskStatus(selectedRisk.id, status);
                      if (status === 'Mitigated') setSelectedRiskId(null);
                    }}
                    className={`rounded-[6px] border px-3 py-1.5 text-[12px] font-medium transition-colors ${
                      selectedRisk.status === status
                        ? 'border-[#1F4FD8] bg-[#EEF2FF] text-[#1F4FD8]'
                        : 'border-[#E5E7EB] bg-white text-[#374151] hover:bg-[#F7F8FA]'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
