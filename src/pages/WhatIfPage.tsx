import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import {
  applyWhatIfScenarioApi,
  fetchBudgetApi,
  fetchWhatIfApi,
  rejectWhatIfApi,
  resetWhatIfApi,
  selectWhatIfScenarioApi,
  type BudgetSummaryResponse,
  type WhatIfStateResponse,
} from '../data/financeApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type { BudgetPlanId } from '../types/fest';
import { APP_TODAY_LABEL, formatINR } from '../utils/format';

const PLAN_LABELS: Record<BudgetPlanId, string> = {
  save: 'Save Money',
  balanced: 'Balanced',
  big: 'Big Show',
};

export function WhatIfPage() {
  const { activeFestId } = useAuth();
  const { syncBudgetSummary, syncWhatIfState, showToast } = useFest();

  const [whatIf, setWhatIf] = useState<WhatIfStateResponse | null>(null);
  const [budget, setBudget] = useState<BudgetSummaryResponse | null>(null);
  const [loading, setLoading] = useState(Boolean(activeFestId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);

  const loadWhatIf = useCallback(
    async (festId: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const [wiRes, budgetRes] = await Promise.all([
          fetchWhatIfApi(festId),
          fetchBudgetApi(festId),
        ]);
        setWhatIf(wiRes);
        setBudget(budgetRes);
        syncWhatIfState(wiRes);
        syncBudgetSummary(budgetRes);
      } catch (err) {
        setLoadError(err instanceof ApiError ? err.message : 'Unable to load scenarios.');
      } finally {
        setLoading(false);
      }
    },
    [syncBudgetSummary, syncWhatIfState]
  );

  useEffect(() => {
    if (!activeFestId) {
      setLoading(false);
      return;
    }
    void loadWhatIf(activeFestId);
  }, [activeFestId, loadWhatIf]);

  const scenarios = whatIf?.scenarios ?? [];
  const scenario =
    scenarios.find((s) => s.id === whatIf?.activeScenarioId) || scenarios[0] || null;
  const decision = whatIf?.decision ?? 'pending';

  const totalBefore = scenario ? scenario.rows.reduce((sum, r) => sum + r.before, 0) : 0;
  const totalAfter = scenario ? scenario.rows.reduce((sum, r) => sum + r.after, 0) : 0;
  const totalDelta = totalAfter - totalBefore;
  const totalPaid = budget ? budget.items.reduce((sum, i) => sum + i.paid, 0) : 0;
  const activePlan = budget?.activePlan ?? 'balanced';
  const currentActiveBudget = budget
    ? budget.items.reduce((sum, i) => sum + i.amounts[activePlan], 0)
    : totalBefore;

  const decisionBadge =
    decision === 'accepted'
      ? { label: 'Accepted', tone: 'green' as const }
      : decision === 'rejected'
      ? { label: 'Rejected', tone: 'red' as const }
      : { label: 'Draft scenario', tone: 'amber' as const };

  const handleSelectScenario = async (scenarioId: string) => {
    if (!activeFestId || busy) return;
    setBusy(true);
    try {
      const next = await selectWhatIfScenarioApi(activeFestId, scenarioId);
      setWhatIf(next);
      syncWhatIfState(next);
      setChangeOpen(false);
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to switch scenario.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async () => {
    if (!activeFestId || !scenario || busy) return;
    setBusy(true);
    try {
      const nextBudget = await applyWhatIfScenarioApi(activeFestId, scenario.id);
      const nextWi = await fetchWhatIfApi(activeFestId);
      setBudget(nextBudget);
      setWhatIf(nextWi);
      syncBudgetSummary(nextBudget);
      syncWhatIfState(nextWi);
      showToast(
        `Scenario accepted. Budget switched to ${PLAN_LABELS[scenario.targetPlan]}.`,
        'green'
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to apply scenario.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    if (!activeFestId || busy) return;
    setBusy(true);
    try {
      const next = await rejectWhatIfApi(activeFestId);
      setWhatIf(next);
      syncWhatIfState(next);
      showToast('Scenario rejected. Active plan unchanged.', 'amber');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update scenario.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (!activeFestId || busy) return;
    setBusy(true);
    try {
      const next = await resetWhatIfApi(activeFestId);
      setWhatIf(next);
      syncWhatIfState(next);
      showToast('Scenario reset.', 'neutral');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to reset scenario.', 'red');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      title="What if"
      headerRight={
        <>
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <button
            type="button"
            disabled={!scenario || busy}
            onClick={() => void handleReset()}
            className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-3.5 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-50"
          >
            Reset scenario
          </button>
        </>
      }
    >
      {!activeFestId ? (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <h2 className="text-[15px] font-semibold text-[#111827]">No active fest</h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Complete Step 1 (Fest details) before running budget scenarios.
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
          Loading scenarios…
        </div>
      ) : loadError ? (
        <div className="rounded-[6px] border border-[#FECACA] bg-white p-6">
          <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadWhatIf(activeFestId)}
            className="mt-4 h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Retry
          </button>
        </div>
      ) : !scenario ? (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <h2 className="text-[15px] font-semibold text-[#111827]">No What-If scenarios yet</h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Add budget categories in the Budget tab first to model funding changes.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Active Scenario Banner */}
          <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <StatusBadge label={decisionBadge.label} tone={decisionBadge.tone} />
                <h2 className="text-[15px] font-semibold text-[#111827] tabular-nums">
                  {scenario.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setChangeOpen(true)}
                className="h-8 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[12px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
              >
                Change scenario
              </button>
            </div>
            <p className="mt-2 text-[13px] text-[#4B5563] tabular-nums">{scenario.description}</p>
          </section>

          {/* 3 Summary Cards */}
          <section className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="text-[12px] font-medium text-[#6B7280]">Current active budget</div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
                {formatINR(currentActiveBudget)}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280]">{PLAN_LABELS[activePlan]} plan</div>
            </div>

            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#6B7280]">Funding change</span>
                <StatusBadge
                  label={totalDelta < 0 ? 'Shortfall' : 'Increase'}
                  tone={totalDelta < 0 ? 'red' : 'green'}
                />
              </div>
              <div
                className={`mt-1.5 text-[24px] font-semibold leading-8 tabular-nums ${
                  totalDelta < 0 ? 'text-[#B91C1C]' : 'text-[#166534]'
                }`}
              >
                {formatINR(totalDelta, true)}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280]">
                {totalDelta < 0 ? 'Sponsor withdrawal' : 'Sponsor addition'}
              </div>
            </div>

            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="text-[12px] font-medium text-[#6B7280]">Revised total</div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
                {formatINR(totalAfter)}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280]">Safety and Reserve protected</div>
            </div>
          </section>

          {/* Before & After Table */}
          <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
            <div className="border-b border-[#E5E7EB] px-4 py-3">
              <h2 className="text-[14px] font-semibold text-[#111827]">
                Before and after comparison
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                    <th className="px-4 py-2.5">Category</th>
                    <th className="px-3 py-2.5 text-right">Before</th>
                    <th className="px-3 py-2.5 text-right">After</th>
                    <th className="px-3 py-2.5 text-right">Change</th>
                    <th className="px-3 py-2.5">Status</th>
                    <th className="px-4 py-2.5">Reason for change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {scenario.rows.map((row) => {
                    const delta = row.after - row.before;
                    const statusLabel =
                      delta < 0 ? 'Reduced' : delta > 0 ? 'Increased' : 'Unchanged';
                    const statusTone = delta < 0 ? 'amber' : 'green';
                    return (
                      <tr key={row.category} className="hover:bg-[#F7F8FA]">
                        <td className="px-4 py-3 font-semibold text-[#111827]">{row.category}</td>
                        <td className="px-3 py-3 text-right tabular-nums text-[#111827]">
                          {formatINR(row.before)}
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums text-[#111827]">
                          {formatINR(row.after)}
                        </td>
                        <td
                          className={`px-3 py-3 text-right tabular-nums ${
                            delta < 0
                              ? 'font-medium text-[#B91C1C]'
                              : delta > 0
                              ? 'font-medium text-[#166534]'
                              : 'text-[#4B5563]'
                          }`}
                        >
                          {formatINR(delta, true)}
                        </td>
                        <td className="px-3 py-3">
                          <StatusBadge label={statusLabel} tone={statusTone} />
                        </td>
                        <td className="px-4 py-3 text-[#4B5563]">{row.reason}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t border-[#D1D5DB] bg-[#F7F8FA] font-semibold text-[#111827]">
                    <td className="px-4 py-3">Total</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatINR(totalBefore)}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatINR(totalAfter)}</td>
                    <td
                      className={`px-3 py-3 text-right tabular-nums ${
                        totalDelta < 0 ? 'text-[#B91C1C]' : 'text-[#166534]'
                      }`}
                    >
                      {formatINR(totalDelta, true)}
                    </td>
                    <td className="px-3 py-3" />
                    <td className="px-4 py-3 font-medium text-[#4B5563] tabular-nums">
                      Reconciles full {formatINR(Math.abs(totalDelta))}{' '}
                      {totalDelta < 0 ? 'shortfall' : 'addition'}.
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          {/* Action bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#E5E7EB] bg-white px-4 py-3.5">
            <p className="text-[13px] text-[#4B5563] tabular-nums">
              {decision === 'accepted'
                ? `Applied. Active budget is now ${formatINR(totalAfter)}. Paid records (${formatINR(totalPaid)}) remain intact.`
                : decision === 'rejected'
                ? `Rejected. Your ${PLAN_LABELS[activePlan]} plan (${formatINR(currentActiveBudget)}) remains active.`
                : `Accepting updates your active budget caps. Already paid records (${formatINR(totalPaid)}) remain intact.`}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleReject()}
                className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-60"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleAccept()}
                className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
              >
                {busy ? 'Applying…' : 'Accept'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Change Scenario Modal */}
      <Modal
        open={changeOpen}
        title="Choose scenario"
        onClose={() => setChangeOpen(false)}
      >
        <div className="space-y-2">
          {scenarios.map((sc) => (
            <button
              key={sc.id}
              type="button"
              disabled={busy}
              onClick={() => void handleSelectScenario(sc.id)}
              className={`flex w-full items-center justify-between rounded-[6px] border px-4 py-3 text-left ${
                scenario && sc.id === scenario.id
                  ? 'border-[#1F4FD8] bg-[#EEF2FF]'
                  : 'border-[#D1D5DB] bg-white hover:bg-[#F7F8FA]'
              }`}
            >
              <div>
                <div className="text-[13px] font-semibold text-[#111827] tabular-nums">
                  {sc.title}
                </div>
                <div className="mt-0.5 text-[12px] text-[#6B7280]">{sc.description}</div>
              </div>
            </button>
          ))}
        </div>
      </Modal>
    </AppShell>
  );
}
