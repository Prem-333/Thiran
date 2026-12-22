import { useState } from 'react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useFest } from '../state/FestContext';
import type { ApprovalItem, TaskItem } from '../types/fest';
import { APP_TODAY_LABEL, daysUntilFest, formatINR, levelLabel } from '../utils/format';

function taskTone(status: TaskItem['status']) {
  if (status === 'Overdue') return 'red';
  if (status === 'Due today') return 'amber';
  return 'green';
}

function approvalTone(status: ApprovalItem['status']) {
  if (status === 'Overdue' || status === 'Waiting') return 'amber';
  return 'green';
}

export function DashboardPage() {
  const { state, addTask, toggleTaskDone, approveItem } = useFest();

  const [addTaskOpen, setAddTaskOpen] = useState(false);
  const [reviewApproval, setReviewApproval] = useState<ApprovalItem | null>(null);
  const [newTask, setNewTask] = useState({
    title: '',
    area: 'Logistics',
    owner: 'Rohan Kulkarni',
    due: 'Tomorrow',
    status: 'Due today' as TaskItem['status'],
  });

  const totalBudget = state.budgetItems.reduce((sum, item) => sum + item.amounts[state.activePlan], 0);
  const totalPaid = state.budgetItems.reduce((sum, item) => sum + item.paid, 0);
  const paidPct = totalBudget > 0 ? ((totalPaid / totalBudget) * 100).toFixed(1) : '0.0';
  const daysLeft = daysUntilFest(state.festDetails.startDate);

  const pendingApprovals = state.approvals.filter((a) => a.status !== 'Approved');
  const overdueApprovals = pendingApprovals.filter((a) => a.status === 'Overdue').length;

  const rankedRisks = [...state.risks].sort(
    (a, b) => b.likelihood * b.impact - a.likelihood * a.impact
  );
  const topThreeRisks = rankedRisks.slice(0, 3);
  const highRiskCount = state.risks.filter((r) => r.likelihood * r.impact >= 12 && r.status !== 'Mitigated').length;

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTask.title.trim()) return;
    addTask(newTask);
    setNewTask({
      title: '',
      area: 'Logistics',
      owner: 'Rohan Kulkarni',
      due: 'Tomorrow',
      status: 'Due today',
    });
    setAddTaskOpen(false);
  };

  return (
    <AppShell
      title="Admin dashboard"
      headerRight={
        <>
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <button
            type="button"
            onClick={() => setAddTaskOpen(true)}
            className="h-9 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Add task
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* 4 Summary Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
            <div className="text-[12px] font-medium text-[#6B7280]">Budget used</div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
              {formatINR(totalPaid)}
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
              of {formatINR(totalBudget)} ({paidPct}% paid)
            </div>
            <div className="mt-3 h-1 w-full overflow-hidden rounded-[2px] bg-[#E5E7EB]">
              <div
                className="h-full bg-[#1F4FD8]"
                style={{ width: `${Math.min(100, Number(paidPct))}%` }}
              />
            </div>
          </div>

          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
            <div className="text-[12px] font-medium text-[#6B7280]">Days left</div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
              {daysLeft}
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
              Fest starts 12 Mar 2027
            </div>
          </div>

          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="whitespace-nowrap text-[12px] font-medium text-[#6B7280]">
                Pending approvals
              </span>
              <StatusBadge
                label={pendingApprovals.length > 0 ? 'Action needed' : 'Clear'}
                tone={pendingApprovals.length > 0 ? 'amber' : 'green'}
              />
            </div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
              {pendingApprovals.length}
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
              {overdueApprovals} overdue
            </div>
          </div>

          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="whitespace-nowrap text-[12px] font-medium text-[#6B7280]">
                Open risks
              </span>
              <StatusBadge
                label={highRiskCount > 0 ? 'Needs review' : 'On track'}
                tone={highRiskCount > 0 ? 'red' : 'green'}
              />
            </div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
              {highRiskCount} high
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
              {state.risks.length} total tracked
            </div>
          </div>
        </section>

        {/* Two-column operational grid */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Today's urgent tasks */}
          <div className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white xl:col-span-7">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
              <h2 className="text-[14px] font-semibold text-[#111827]">Today&apos;s urgent tasks</h2>
              <span className="text-[12px] text-[#6B7280] tabular-nums">
                {state.tasks.length} tasks
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                    <th className="px-4 py-2.5">Task</th>
                    <th className="px-3 py-2.5">Area</th>
                    <th className="px-3 py-2.5">Owner</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Due</th>
                    <th className="px-4 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {state.tasks.map((task) => (
                    <tr
                      key={task.id}
                      onClick={() => toggleTaskDone(task.id)}
                      className="cursor-pointer hover:bg-[#F7F8FA]"
                      title="Click to toggle done"
                    >
                      <td
                        className={`px-4 py-3 font-medium ${
                          task.status === 'Done' ? 'text-[#6B7280] line-through' : 'text-[#111827]'
                        }`}
                      >
                        {task.title}
                      </td>
                      <td className="px-3 py-3 text-[#4B5563]">{task.area}</td>
                      <td className="px-3 py-3 text-[#4B5563]">{task.owner}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                        {task.due}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <StatusBadge label={task.status} tone={taskTone(task.status)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pending approvals */}
          <div className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white xl:col-span-5">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
              <h2 className="text-[14px] font-semibold text-[#111827]">Pending approvals</h2>
              <span className="text-[12px] text-[#6B7280] tabular-nums">
                {pendingApprovals.length} pending
              </span>
            </div>
            <ul className="divide-y divide-[#E5E7EB]">
              {state.approvals.map((item) => (
                <li key={item.id} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-[#111827]">{item.title}</p>
                      <p className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
                        {item.requester} · {item.amountOrType}
                      </p>
                    </div>
                    <StatusBadge label={item.status} tone={approvalTone(item.status)} />
                  </div>
                  <div className="mt-2 flex items-center gap-3 text-[12px] font-medium">
                    {item.status !== 'Approved' && (
                      <button
                        type="button"
                        onClick={() => approveItem(item.id)}
                        className="text-[#1F4FD8] hover:underline"
                      >
                        Approve
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setReviewApproval(item)}
                      className="text-[#4B5563] hover:text-[#111827] hover:underline"
                    >
                      Review
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Top 3 risks */}
        <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
          <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
            <h2 className="text-[14px] font-semibold text-[#111827]">Top 3 risks</h2>
            <span className="text-[12px] text-[#6B7280] tabular-nums">
              {state.risks.length} total tracked
            </span>
          </div>
          <div className="overflow-x-auto">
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
                  <th className="px-4 py-2.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {topThreeRisks.map((risk) => {
                  const score = risk.likelihood * risk.impact;
                  return (
                    <tr key={risk.id} className="hover:bg-[#F7F8FA]">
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
                        <StatusBadge
                          label={score >= 16 ? 'High' : 'Medium'}
                          tone={score >= 16 ? 'red' : 'amber'}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Add Task Modal */}
      <Modal
        open={addTaskOpen}
        title="Add urgent task"
        onClose={() => setAddTaskOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddTaskOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-task-form"
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Add task
            </button>
          </>
        }
      >
        <form id="add-task-form" onSubmit={handleAddTask} className="space-y-3">
          <div>
            <label htmlFor="task-title" className="block text-[13px] font-medium text-[#111827]">
              Task
            </label>
            <input
              id="task-title"
              required
              placeholder="e.g. Confirm Gate 3 barricade drop-off"
              value={newTask.title}
              onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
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
                value={newTask.area}
                onChange={(e) => setNewTask({ ...newTask, area: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                {['Logistics', 'Stage', 'Safety', 'Schedule', 'Volunteers', 'Marketing'].map((a) => (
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
                value={newTask.owner}
                onChange={(e) => setNewTask({ ...newTask, owner: e.target.value })}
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
                value={newTask.due}
                onChange={(e) => setNewTask({ ...newTask, due: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
            <div>
              <label htmlFor="task-status" className="block text-[13px] font-medium text-[#111827]">
                Status
              </label>
              <select
                id="task-status"
                value={newTask.status}
                onChange={(e) => setNewTask({ ...newTask, status: e.target.value as TaskItem['status'] })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                <option value="Overdue">Overdue</option>
                <option value="Due today">Due today</option>
                <option value="In progress">In progress</option>
                <option value="On track">On track</option>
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
          reviewApproval ? `${reviewApproval.requester} · ${reviewApproval.amountOrType}` : undefined
        }
        onClose={() => setReviewApproval(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setReviewApproval(null)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Close
            </button>
            {reviewApproval && reviewApproval.status !== 'Approved' && (
              <button
                type="button"
                onClick={() => {
                  approveItem(reviewApproval.id);
                  setReviewApproval(null);
                }}
                className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
              >
                Approve
              </button>
            )}
          </>
        }
      >
        {reviewApproval && (
          <div className="space-y-3 text-[13px]">
            <StatusBadge
              label={reviewApproval.status}
              tone={approvalTone(reviewApproval.status)}
            />
            <p className="leading-5 text-[#374151]">{reviewApproval.notes}</p>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
