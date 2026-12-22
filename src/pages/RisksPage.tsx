import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Info, Search } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import { createRiskApi, fetchRisksApi, updateRiskStatusApi } from '../data/vendorsRisksApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type { RiskItem, RiskStatus } from '../types/fest';
import { APP_TODAY_LABEL, levelLabel } from '../utils/format';

function riskTone(status: RiskStatus) {
  if (status === 'Open') return 'red';
  if (status === 'Watch') return 'amber';
  return 'green';
}

export function RisksPage() {
  const { activeFestId } = useAuth();
  const { syncRisks, showToast } = useFest();

  const [risks, setRisks] = useState<RiskItem[]>([]);
  const [loading, setLoading] = useState(Boolean(activeFestId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | RiskStatus>('all');
  const [ownerFilter, setOwnerFilter] = useState('all');
  const [addOpen, setAddOpen] = useState(false);
  const [selectedRisk, setSelectedRisk] = useState<RiskItem | null>(null);

  const [newRisk, setNewRisk] = useState({
    title: '',
    likelihood: 3,
    impact: 3,
    owner: 'Ananya Nair',
    warningSign: '',
    actionPlan: '',
    status: 'Watch' as RiskStatus,
  });

  const loadRisks = useCallback(
    async (festId: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetchRisksApi(festId);
        setRisks(res.risks);
        syncRisks(res.risks);
      } catch (err) {
        setLoadError(err instanceof ApiError ? err.message : 'Unable to load risks.');
      } finally {
        setLoading(false);
      }
    },
    [syncRisks]
  );

  useEffect(() => {
    if (!activeFestId) {
      setLoading(false);
      return;
    }
    void loadRisks(activeFestId);
  }, [activeFestId, loadRisks]);

  const ranked = [...risks].sort((a, b) => b.likelihood * b.impact - a.likelihood * a.impact);
  const owners = Array.from(new Set(risks.map((r) => r.owner)));

  const visible = ranked.filter((r) => {
    const q = query.trim().toLowerCase();
    const matchQ =
      !q ||
      r.title.toLowerCase().includes(q) ||
      r.owner.toLowerCase().includes(q) ||
      r.actionPlan.toLowerCase().includes(q);
    const matchStatus = statusFilter === 'all' || r.status === statusFilter;
    const matchOwner = ownerFilter === 'all' || r.owner === ownerFilter;
    return matchQ && matchStatus && matchOwner;
  });

  const highCount = ranked.filter((r) => r.likelihood * r.impact >= 12).length;
  const medCount = ranked.filter((r) => {
    const s = r.likelihood * r.impact;
    return s >= 6 && s <= 11;
  }).length;
  const lowCount = ranked.filter((r) => r.likelihood * r.impact <= 5).length;

  const handleAddRisk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFestId || busy || !newRisk.title.trim()) return;
    setBusy(true);
    try {
      const res = await createRiskApi(activeFestId, newRisk);
      setRisks(res.risks);
      syncRisks(res.risks);
      setNewRisk({
        title: '',
        likelihood: 3,
        impact: 3,
        owner: 'Ananya Nair',
        warningSign: '',
        actionPlan: '',
        status: 'Watch',
      });
      setAddOpen(false);
      showToast('Risk logged.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not save risk.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateRiskStatus = async (riskId: string, status: RiskStatus) => {
    if (!activeFestId || busy) return;
    setBusy(true);
    try {
      const res = await updateRiskStatusApi(activeFestId, riskId, status);
      setRisks(res.risks);
      syncRisks(res.risks);
      setSelectedRisk(null);
      showToast(`Risk marked ${status}.`, status === 'Open' ? 'red' : status === 'Watch' ? 'amber' : 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update risk status.', 'red');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      title="Risks"
      headerRight={
        <>
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <button
            type="button"
            disabled={!activeFestId || loading}
            onClick={() => setAddOpen(true)}
            className="h-9 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-50"
          >
            Add risk
          </button>
        </>
      }
    >
      {!activeFestId ? (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <h2 className="text-[15px] font-semibold text-[#111827]">No active fest</h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Complete Step 1 (Fest details) before tracking risks.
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
          Loading risk register…
        </div>
      ) : loadError ? (
        <div className="rounded-[6px] border border-[#FECACA] bg-white p-6">
          <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadRisks(activeFestId)}
            className="mt-4 h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Retry
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary Cards */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="text-[12px] font-medium text-[#6B7280]">Total risks</div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
                {ranked.length}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280]">Ranked by score (max 25)</div>
            </div>

            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#6B7280]">High risks</span>
                <StatusBadge label="Open" tone="red" />
              </div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
                {highCount}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280]">Score 12 or above</div>
            </div>

            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#6B7280]">Medium risks</span>
                <StatusBadge label="Watch" tone="amber" />
              </div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
                {medCount}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280]">Score 6 to 11</div>
            </div>

            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-medium text-[#6B7280]">Low / mitigated</span>
                <StatusBadge label="Ready" tone="green" />
              </div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
                {lowCount}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280]">Controls in place</div>
            </div>
          </section>

          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative min-w-[220px] flex-1 max-w-[300px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6B7280]" />
              <input
                type="text"
                placeholder="Search risks or owners..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white pl-9 pr-3 text-[13px] placeholder:text-[#9CA3AF] focus:border-[#1F4FD8] focus:outline-none"
              />
            </div>

            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | RiskStatus)}
              className="h-9 min-w-[140px] rounded-[6px] border border-[#D1D5DB] bg-white pl-3 text-[13px] text-[#111827]"
            >
              <option value="all">Status: All</option>
              <option value="Open">Open</option>
              <option value="Watch">Watch</option>
              <option value="Mitigated">Mitigated</option>
            </select>

            <select
              aria-label="Filter by owner"
              value={ownerFilter}
              onChange={(e) => setOwnerFilter(e.target.value)}
              className="h-9 min-w-[144px] rounded-[6px] border border-[#D1D5DB] bg-white pl-3 text-[13px] text-[#111827]"
            >
              <option value="all">Owner: All</option>
              {owners.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>

            <span className="ml-auto text-[12px] text-[#6B7280]">Sorted by score (high to low)</span>
          </div>

          {/* Risk Table */}
          <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                    <th className="px-3 py-2.5 text-center">Rank</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Score</th>
                    <th className="px-3 py-2.5">Risk</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Likelihood</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Impact</th>
                    <th className="px-3 py-2.5">Owner</th>
                    <th className="px-3 py-2.5">Warning sign</th>
                    <th className="px-3 py-2.5">Action plan</th>
                    <th className="px-4 py-2.5 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {visible.map((risk, idx) => {
                    const score = risk.likelihood * risk.impact;
                    return (
                      <tr
                        key={risk.id}
                        onClick={() => setSelectedRisk(risk)}
                        className="cursor-pointer hover:bg-[#F7F8FA]"
                        title="Click to update risk status"
                      >
                        <td className="px-3 py-3 text-center text-[#4B5563] tabular-nums">{idx + 1}</td>
                        <td className="px-3 py-3 whitespace-nowrap font-semibold text-[#111827] tabular-nums">
                          {score} / 25
                        </td>
                        <td className="px-3 py-3 font-semibold text-[#111827]">{risk.title}</td>
                        <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                          {levelLabel(risk.likelihood)} ({risk.likelihood})
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                          {levelLabel(risk.impact)} ({risk.impact})
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-[#4B5563]">{risk.owner}</td>
                        <td className="px-3 py-3 text-[#4B5563]">{risk.warningSign}</td>
                        <td className="px-3 py-3 text-[#4B5563]">{risk.actionPlan}</td>
                        <td className="px-4 py-3 text-right">
                          <StatusBadge label={risk.status} tone={riskTone(risk.status)} />
                        </td>
                      </tr>
                    );
                  })}
                  {visible.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-[13px] text-[#6B7280]">
                        {risks.length === 0
                          ? 'No risks logged yet.'
                          : 'No risks match your filters.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <div className="flex items-start gap-2.5 rounded-[6px] border border-[#E5E7EB] bg-white px-4 py-3 text-[13px] text-[#4B5563]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#6B7280]" strokeWidth={1.75} />
            <p className="tabular-nums">
              Score = Likelihood (1–5) × Impact (1–5). Review all Open risks weekly before 12 Mar
              2027.
            </p>
          </div>
        </div>
      )}

      {/* Update Risk Status Modal */}
      <Modal
        open={Boolean(selectedRisk)}
        title={selectedRisk?.title || ''}
        subtitle={
          selectedRisk
            ? `Score ${selectedRisk.likelihood * selectedRisk.impact} / 25 · Owner: ${selectedRisk.owner}`
            : undefined
        }
        onClose={() => setSelectedRisk(null)}
      >
        {selectedRisk && (
          <div className="space-y-4 text-[13px]">
            <div>
              <div className="text-[12px] font-medium text-[#6B7280]">Warning sign</div>
              <p className="mt-0.5 text-[#111827]">{selectedRisk.warningSign}</p>
            </div>
            <div>
              <div className="text-[12px] font-medium text-[#6B7280]">Action plan</div>
              <p className="mt-0.5 text-[#111827]">{selectedRisk.actionPlan}</p>
            </div>
            <div>
              <div className="mb-2 text-[12px] font-medium text-[#6B7280]">Update status</div>
              <div className="grid grid-cols-3 gap-2">
                {(['Open', 'Watch', 'Mitigated'] as RiskStatus[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={busy}
                    onClick={() => void handleUpdateRiskStatus(selectedRisk.id, s)}
                    className={`h-9 rounded-[6px] border text-[13px] font-medium disabled:opacity-60 ${
                      selectedRisk.status === s
                        ? 'border-[#1F4FD8] bg-[#EEF2FF] text-[#1F4FD8]'
                        : 'border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Add Risk Modal */}
      <Modal
        open={addOpen}
        title="Add risk"
        onClose={() => setAddOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-risk-form"
              disabled={busy}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              {busy ? 'Saving…' : 'Save risk'}
            </button>
          </>
        }
      >
        <form id="add-risk-form" onSubmit={(e) => void handleAddRisk(e)} className="space-y-3">
          <div>
            <label htmlFor="r-title" className="block text-[13px] font-medium text-[#111827]">
              Risk description
            </label>
            <input
              id="r-title"
              required
              value={newRisk.title}
              onChange={(e) => setNewRisk({ ...newRisk, title: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="r-l" className="block text-[13px] font-medium text-[#111827]">
                Likelihood (1–5)
              </label>
              <input
                id="r-l"
                type="number"
                min={1}
                max={5}
                value={newRisk.likelihood}
                onChange={(e) =>
                  setNewRisk({
                    ...newRisk,
                    likelihood: Math.min(5, Math.max(1, Number(e.target.value) || 1)),
                  })
                }
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="r-i" className="block text-[13px] font-medium text-[#111827]">
                Impact (1–5)
              </label>
              <input
                id="r-i"
                type="number"
                min={1}
                max={5}
                value={newRisk.impact}
                onChange={(e) =>
                  setNewRisk({
                    ...newRisk,
                    impact: Math.min(5, Math.max(1, Number(e.target.value) || 1)),
                  })
                }
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="r-status" className="block text-[13px] font-medium text-[#111827]">
                Status
              </label>
              <select
                id="r-status"
                value={newRisk.status}
                onChange={(e) => setNewRisk({ ...newRisk, status: e.target.value as RiskStatus })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-2 text-[13px]"
              >
                <option value="Open">Open</option>
                <option value="Watch">Watch</option>
                <option value="Mitigated">Mitigated</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="r-owner" className="block text-[13px] font-medium text-[#111827]">
              Owner
            </label>
            <input
              id="r-owner"
              value={newRisk.owner}
              onChange={(e) => setNewRisk({ ...newRisk, owner: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
          <div>
            <label htmlFor="r-warn" className="block text-[13px] font-medium text-[#111827]">
              Warning sign
            </label>
            <input
              id="r-warn"
              required
              value={newRisk.warningSign}
              onChange={(e) => setNewRisk({ ...newRisk, warningSign: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
          <div>
            <label htmlFor="r-plan" className="block text-[13px] font-medium text-[#111827]">
              Action plan
            </label>
            <input
              id="r-plan"
              required
              value={newRisk.actionPlan}
              onChange={(e) => setNewRisk({ ...newRisk, actionPlan: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
