import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, AlertTriangle, Info } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import {
  addBudgetItemApi,
  fetchBudgetApi,
  fetchSponsorsApi,
  markSponsorWithdrawnApi,
  switchBudgetPlanApi,
  updateBudgetPaidApi,
  type BudgetSummaryResponse,
} from '../data/financeApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type {
  BudgetLineItem,
  BudgetPlanId,
  BudgetStatus,
  PriorityKind,
  SponsorItem,
} from '../types/fest';
import { APP_TODAY_LABEL, formatINR } from '../utils/format';

const PLAN_LABELS: Record<BudgetPlanId, string> = {
  save: 'Save Money',
  balanced: 'Balanced',
  big: 'Big Show',
};

function deriveStatus(item: BudgetLineItem, amount: number): BudgetStatus {
  if (item.category.toLowerCase() === 'reserve') return 'Held';
  if (amount > 0 && item.paid >= amount) return 'Paid';
  if (item.paid > 0 && item.paid < amount) return 'Partial';
  if (item.priority === 'Optional') return 'Unpaid';
  return 'Scheduled';
}

function statusTone(status: BudgetStatus) {
  if (status === 'Paid' || status === 'Held') return 'green';
  if (status === 'Unpaid') return 'red';
  return 'amber';
}

export function BudgetPage() {
  const { activeFestId } = useAuth();
  const { syncBudgetSummary, syncSponsors, showToast } = useFest();
  const navigate = useNavigate();

  const [budget, setBudget] = useState<BudgetSummaryResponse | null>(null);
  const [sponsors, setSponsors] = useState<SponsorItem[]>([]);
  const [loading, setLoading] = useState(Boolean(activeFestId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [priorityFilter, setPriorityFilter] = useState<'all' | PriorityKind>('all');
  const [addOpen, setAddOpen] = useState(false);
  const [editPaidItem, setEditPaidItem] = useState<BudgetLineItem | null>(null);
  const [paidDraft, setPaidDraft] = useState(0);

  const [newItem, setNewItem] = useState({
    category: '',
    priority: 'Optional' as PriorityKind,
    amount: 25000,
    paid: 0,
    dueDate: '25 Feb 2027',
  });

  const loadBudgetData = useCallback(
    async (festId: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const [budgetRes, sponsorsRes] = await Promise.all([
          fetchBudgetApi(festId),
          fetchSponsorsApi(festId),
        ]);
        setBudget(budgetRes);
        setSponsors(sponsorsRes.sponsors);
        syncBudgetSummary(budgetRes);
        syncSponsors(sponsorsRes.sponsors);
      } catch (err) {
        setLoadError(err instanceof ApiError ? err.message : 'Unable to load budget.');
      } finally {
        setLoading(false);
      }
    },
    [syncBudgetSummary, syncSponsors]
  );

  useEffect(() => {
    if (!activeFestId) {
      setLoading(false);
      return;
    }
    void loadBudgetData(activeFestId);
  }, [activeFestId, loadBudgetData]);

  const activePlan = budget?.activePlan ?? 'balanced';
  const items = budget?.items ?? [];

  const planTotal = (plan: BudgetPlanId) =>
    items.reduce((sum, item) => sum + item.amounts[plan], 0);

  const activeTotal = planTotal(activePlan);
  const activePaid = items.reduce((sum, item) => sum + item.paid, 0);
  const activeRemaining = Math.max(0, activeTotal - activePaid);
  const paidPct = activeTotal > 0 ? ((activePaid / activeTotal) * 100).toFixed(1) : '0.0';
  const mustHaveTotal = items
    .filter((i) => i.priority === 'Must-have')
    .reduce((sum, i) => sum + i.amounts[activePlan], 0);
  const mustHavePct = activeTotal > 0 ? ((mustHaveTotal / activeTotal) * 100).toFixed(1) : '0.0';

  const visibleItems = items.filter((item) =>
    priorityFilter === 'all' ? true : item.priority === priorityFilter
  );

  const visibleAmount = visibleItems.reduce((sum, i) => sum + i.amounts[activePlan], 0);
  const visiblePaid = visibleItems.reduce((sum, i) => sum + i.paid, 0);
  const visibleRemaining = visibleAmount - visiblePaid;
  const mustHaveCount = visibleItems.filter((i) => i.priority === 'Must-have').length;
  const optionalCount = visibleItems.filter((i) => i.priority === 'Optional').length;

  const reserveAmount =
    items.find((i) => i.category.toLowerCase() === 'reserve')?.amounts[activePlan] ?? 0;
  const reservePct = activeTotal > 0 ? Math.round((reserveAmount / activeTotal) * 100) : 0;

  const exportCsv = () => {
    const header = ['Category', 'Priority', 'Amount (INR)', 'Paid (INR)', 'Remaining (INR)', 'Due date', 'Status'];
    const rows = items.map((item) => {
      const amount = item.amounts[activePlan];
      return [
        `"${item.category}"`,
        item.priority,
        amount,
        item.paid,
        amount - item.paid,
        `"${item.dueDate}"`,
        deriveStatus(item, amount),
      ].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `festpilot-budget-${activePlan}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    showToast(`Exported ${PLAN_LABELS[activePlan]} plan CSV.`, 'green');
  };

  const handleSwitchPlan = async (plan: BudgetPlanId) => {
    if (!activeFestId || busy || plan === activePlan) return;
    setBusy(true);
    try {
      const next = await switchBudgetPlanApi(activeFestId, plan);
      setBudget(next);
      syncBudgetSummary(next);
      showToast(`Switched to ${PLAN_LABELS[plan]} plan.`, 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to switch plan.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFestId || busy || !newItem.category.trim()) return;
    setBusy(true);
    try {
      const next = await addBudgetItemApi(activeFestId, {
        category: newItem.category.trim(),
        priority: newItem.priority,
        amount: newItem.amount,
        paid: newItem.paid,
        dueDate: newItem.dueDate || '—',
      });
      setBudget(next);
      syncBudgetSummary(next);
      setNewItem({ category: '', priority: 'Optional', amount: 25000, paid: 0, dueDate: '25 Feb 2027' });
      setAddOpen(false);
      showToast('Line item added.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not add line item.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleSavePaid = async () => {
    if (!activeFestId || !editPaidItem || busy) return;
    setBusy(true);
    try {
      const next = await updateBudgetPaidApi(activeFestId, editPaidItem.id, paidDraft);
      setBudget(next);
      syncBudgetSummary(next);
      setEditPaidItem(null);
      showToast('Paid amount updated.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update paid amount.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdrawSponsor = async (sponsorId: string) => {
    if (!activeFestId || busy) return;
    setBusy(true);
    try {
      const res = await markSponsorWithdrawnApi(activeFestId, sponsorId);
      setSponsors(res.sponsors);
      syncSponsors(res.sponsors);
      showToast('Sponsor withdrawal logged.', 'amber');
      navigate('/agent');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update sponsor.', 'red');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      title="Budget"
      headerRight={
        <>
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <button
            type="button"
            disabled={!budget || items.length === 0}
            onClick={exportCsv}
            className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-3.5 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-50"
          >
            Export CSV
          </button>
          <button
            type="button"
            disabled={!activeFestId || !budget}
            onClick={() => setAddOpen(true)}
            className="h-9 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-50"
          >
            Add line item
          </button>
        </>
      }
    >
      {!activeFestId ? (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <h2 className="text-[15px] font-semibold text-[#111827]">No active fest</h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Complete Step 1 (Fest details) before managing your budget.
          </p>
          <Link
            to="/setup/details"
            className="mt-4 inline-flex h-9 items-center rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Go to Fest Setup
          </Link>
        </div>
      ) : loading ? (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center text-[13px] text-[#6B7280]">
          Loading budget plans…
        </div>
      ) : loadError || !budget ? (
        <div className="rounded-[6px] border border-[#FECACA] bg-white p-6">
          <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loadError || 'Unable to load budget.'}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadBudgetData(activeFestId)}
            className="mt-4 h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Reserve 10% warning banner */}
          {budget.reserveWarning && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-[13px] text-[#92400E]">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span className="font-medium tabular-nums">
                  Reserve target ({formatINR(budget.backupReserveTarget)}) is below 10% of the{' '}
                  {formatINR(budget.totalBudgetSetting)} budget.
                </span>
              </div>
              <Link
                to="/setup/details"
                className="text-[12px] font-semibold text-[#92400E] underline"
              >
                Adjust in Setup
              </Link>
            </div>
          )}

          {/* Plan Tabs */}
          <div className="flex flex-wrap items-center gap-6 border-b border-[#E5E7EB]">
            {(['save', 'balanced', 'big'] as BudgetPlanId[]).map((plan) => {
              const active = activePlan === plan;
              return (
                <button
                  key={plan}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSwitchPlan(plan)}
                  className={`-mb-px border-b-2 pb-3 text-[14px] font-medium tabular-nums transition-colors ${
                    active
                      ? 'border-[#1F4FD8] text-[#1F4FD8]'
                      : 'border-transparent text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {PLAN_LABELS[plan]} · {formatINR(planTotal(plan))}
                </button>
              );
            })}
          </div>

          {/* 4 Summary Cards */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="text-[12px] font-medium text-[#6B7280]">Total budget</div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
                {formatINR(activeTotal)}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280]">
                {PLAN_LABELS[activePlan]} plan
              </div>
            </div>

            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="text-[12px] font-medium text-[#6B7280]">Paid to date</div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
                {formatINR(activePaid)}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">{paidPct}% of total</div>
              <div className="mt-3 h-1 w-full overflow-hidden rounded-[2px] bg-[#E5E7EB]">
                <div
                  className="h-full bg-[#1F4FD8]"
                  style={{ width: `${Math.min(100, Number(paidPct))}%` }}
                />
              </div>
            </div>

            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="text-[12px] font-medium text-[#6B7280]">Remaining</div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
                {formatINR(activeRemaining)}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
                Across {items.filter((i) => i.amounts[activePlan] - i.paid > 0).length} categories
              </div>
            </div>

            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="text-[12px] font-medium text-[#6B7280]">Must-have total</div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 tracking-[-0.01em] text-[#111827] tabular-nums">
                {formatINR(mustHaveTotal)}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
                {mustHavePct}% of plan
              </div>
            </div>
          </section>

          {/* Budget Table */}
          <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] px-4 py-3">
              <h2 className="text-[14px] font-semibold text-[#111827]">
                {PLAN_LABELS[activePlan]} plan breakdown
              </h2>
              <div className="flex items-center gap-3">
                <select
                  aria-label="Filter budget items"
                  value={priorityFilter}
                  onChange={(e) => setPriorityFilter(e.target.value as 'all' | PriorityKind)}
                  className="h-8 min-w-[120px] rounded-[6px] border border-[#D1D5DB] bg-white pl-3 text-[13px] text-[#111827]"
                >
                  <option value="all">All items</option>
                  <option value="Must-have">Must-have</option>
                  <option value="Optional">Optional</option>
                </select>
                <span className="text-[12px] text-[#6B7280] tabular-nums">
                  {visibleItems.length} categories
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-4 py-2.5">Priority</th>
                    <th className="px-4 py-2.5 text-right">Amount</th>
                    <th className="px-4 py-2.5 text-right">Paid</th>
                    <th className="px-4 py-2.5 text-right">Remaining</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Due date</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {visibleItems.map((item) => {
                    const amount = item.amounts[activePlan];
                    const remaining = amount - item.paid;
                    const status = deriveStatus(item, amount);
                    return (
                      <tr
                        key={item.id}
                        onClick={() => {
                          setEditPaidItem(item);
                          setPaidDraft(item.paid);
                        }}
                        className="cursor-pointer hover:bg-[#F7F8FA]"
                        title="Click to update paid amount"
                      >
                        <td className="px-4 py-3 font-semibold text-[#111827]">{item.category}</td>
                        <td className="px-4 py-3">
                          <StatusBadge label={item.priority} tone="neutral" />
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#111827]">
                          {formatINR(amount)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#111827]">
                          {formatINR(item.paid)}
                        </td>
                        <td
                          className={`px-4 py-3 text-right tabular-nums ${
                            remaining < 0 ? 'font-medium text-[#B91C1C]' : 'text-[#111827]'
                          }`}
                        >
                          {formatINR(remaining)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap tabular-nums text-[#4B5563]">
                          {item.dueDate}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge label={status} tone={statusTone(status)} />
                        </td>
                      </tr>
                    );
                  })}
                  {visibleItems.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-[#6B7280]">
                        No budget line items added yet.
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-t border-[#D1D5DB] bg-[#F7F8FA] font-semibold text-[#111827]">
                    <td className="px-4 py-3">Total</td>
                    <td className="px-4 py-3 text-[12px] font-medium text-[#4B5563]">
                      {mustHaveCount} must-have, {optionalCount} optional
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(visibleAmount)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(visiblePaid)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{formatINR(visibleRemaining)}</td>
                    <td className="px-4 py-3">—</td>
                    <td className="px-4 py-3" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Note Row */}
          <div className="flex items-start gap-2.5 rounded-[6px] border border-[#E5E7EB] bg-white px-4 py-3 text-[13px] text-[#4B5563]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#6B7280]" strokeWidth={1.75} />
            <p className="tabular-nums">
              Reserve of {formatINR(reserveAmount)} ({reservePct}%) is held for emergency expenses.
              Switching plans adjusts category caps without deleting paid records.
            </p>
          </div>

          {/* Sponsor Tracker: Promised vs Received */}
          <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-4 py-3">
              <h2 className="text-[14px] font-semibold text-[#111827]">
                Sponsor tracker (Promised vs Received)
              </h2>
              <span className="text-[12px] text-[#6B7280] tabular-nums">
                {formatINR(sponsors.reduce((s, x) => s + x.received, 0))} received of{' '}
                {formatINR(
                  sponsors
                    .filter((x) => x.status !== 'Withdrawn')
                    .reduce((s, x) => s + x.promised, 0)
                )}{' '}
                promised
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                    <th className="px-4 py-2.5">Sponsor</th>
                    <th className="px-3 py-2.5">Tier</th>
                    <th className="px-3 py-2.5 text-right">Promised</th>
                    <th className="px-3 py-2.5 text-right">Received</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Due date</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {sponsors.map((sp) => (
                    <tr key={sp.id} className="hover:bg-[#F7F8FA]">
                      <td className="px-4 py-3 font-semibold text-[#111827]">{sp.name}</td>
                      <td className="px-3 py-3 text-[#4B5563]">{sp.tier}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-[#111827]">
                        {formatINR(sp.promised)}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-[#111827]">
                        {formatINR(sp.received)}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                        {sp.dueDate}
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge
                          label={sp.status}
                          tone={
                            sp.status === 'Received'
                              ? 'green'
                              : sp.status === 'Withdrawn'
                              ? 'red'
                              : 'amber'
                          }
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {sp.status !== 'Withdrawn' && sp.received < sp.promised && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleWithdrawSponsor(sp.id)}
                            className="text-[12px] font-medium text-[#B91C1C] hover:underline disabled:opacity-50"
                          >
                            Report withdrawal
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                  {sponsors.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-6 text-center text-[#6B7280]">
                        No sponsors recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* Add Line Item Modal */}
      <Modal
        open={addOpen}
        title="Add line item"
        onClose={() => setAddOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-budget-form"
              disabled={busy}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              {busy ? 'Adding…' : 'Add item'}
            </button>
          </>
        }
      >
        <form id="add-budget-form" onSubmit={(e) => void handleAddItem(e)} className="space-y-3">
          <div>
            <label htmlFor="b-cat" className="block text-[13px] font-medium text-[#111827]">
              Category
            </label>
            <input
              id="b-cat"
              required
              placeholder="e.g. Decor and signage"
              value={newItem.category}
              onChange={(e) => setNewItem({ ...newItem, category: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="b-prio" className="block text-[13px] font-medium text-[#111827]">
                Priority
              </label>
              <select
                id="b-prio"
                value={newItem.priority}
                onChange={(e) => setNewItem({ ...newItem, priority: e.target.value as PriorityKind })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                <option value="Must-have">Must-have</option>
                <option value="Optional">Optional</option>
              </select>
            </div>
            <div>
              <label htmlFor="b-amt" className="block text-[13px] font-medium text-[#111827]">
                Amount (₹)
              </label>
              <input
                id="b-amt"
                type="number"
                min={0}
                step={1000}
                value={newItem.amount}
                onChange={(e) => setNewItem({ ...newItem, amount: Number(e.target.value) || 0 })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="b-paid" className="block text-[13px] font-medium text-[#111827]">
                Paid so far (₹)
              </label>
              <input
                id="b-paid"
                type="number"
                min={0}
                step={1000}
                value={newItem.paid}
                onChange={(e) => setNewItem({ ...newItem, paid: Number(e.target.value) || 0 })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="b-due" className="block text-[13px] font-medium text-[#111827]">
                Due date
              </label>
              <input
                id="b-due"
                value={newItem.dueDate}
                onChange={(e) => setNewItem({ ...newItem, dueDate: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Record Payment Modal */}
      <Modal
        open={Boolean(editPaidItem)}
        title={editPaidItem ? `Update paid: ${editPaidItem.category}` : ''}
        onClose={() => setEditPaidItem(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setEditPaidItem(null)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSavePaid()}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Save paid amount'}
            </button>
          </>
        }
      >
        {editPaidItem && (
          <div className="space-y-3 text-[13px]">
            <p className="text-[#4B5563] tabular-nums">
              Allocated ({PLAN_LABELS[activePlan]}):{' '}
              <strong className="text-[#111827]">
                {formatINR(editPaidItem.amounts[activePlan])}
              </strong>
            </p>
            <div>
              <label htmlFor="edit-paid" className="block text-[13px] font-medium text-[#111827]">
                Paid amount (₹)
              </label>
              <input
                id="edit-paid"
                type="number"
                min={0}
                step={1000}
                value={paidDraft}
                onChange={(e) => setPaidDraft(Number(e.target.value) || 0)}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[14px] tabular-nums"
              />
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
