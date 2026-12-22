import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SetupStepper } from '../components/SetupStepper';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import {
  fetchFestSetup,
  reorderPrioritiesApi,
  type FestSetupBundle,
} from '../data/setupApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import {
  diffDaysInclusive,
  formatFestDateRange,
  formatINR,
  formatINRPlain,
} from '../utils/format';

export function PrioritiesReviewPage() {
  const { activeFestId } = useAuth();
  const { syncSetupBundle, showToast } = useFest();
  const navigate = useNavigate();

  const [bundle, setBundle] = useState<FestSetupBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingOrder, setSavingOrder] = useState(false);

  const loadReview = useCallback(async (festId: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchFestSetup(festId);
      setBundle(data);
      syncSetupBundle(data);
    } catch (err) {
      setLoadError(
        err instanceof ApiError ? err.message : 'Unable to load fest review.'
      );
    } finally {
      setLoading(false);
    }
  }, [syncSetupBundle]);

  useEffect(() => {
    if (!activeFestId) {
      setLoading(false);
      return;
    }
    void loadReview(activeFestId);
  }, [activeFestId, loadReview]);

  const moveItem = async (index: number, direction: -1 | 1) => {
    if (!bundle || !activeFestId || savingOrder) return;
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= bundle.priorities.length) return;

    const prevPriorities = bundle.priorities;
    const copy = [...prevPriorities];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    const reordered = copy.map((item, idx) => ({ ...item, rank: idx + 1 }));

    setBundle({ ...bundle, priorities: reordered });
    setSavingOrder(true);
    try {
      const { priorities } = await reorderPrioritiesApi(
        activeFestId,
        reordered.map((p) => p.id)
      );
      const updatedBundle = { ...bundle, priorities };
      setBundle(updatedBundle);
      syncSetupBundle(updatedBundle);
    } catch (err) {
      setBundle({ ...bundle, priorities: prevPriorities });
      showToast(
        err instanceof ApiError ? err.message : 'Failed to save priority order.',
        'red'
      );
    } finally {
      setSavingOrder(false);
    }
  };

  const renderContent = () => {
    if (!activeFestId) {
      return (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <h2 className="text-[15px] font-semibold text-[#111827]">Create your fest first</h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Complete Step 1 (Fest details) before ranking priorities and reviewing your plan.
          </p>
          <Link
            to="/setup/details"
            className="mt-4 inline-flex h-9 items-center rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Go to Step 1
          </Link>
        </div>
      );
    }

    if (loading) {
      return (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center text-[13px] text-[#6B7280]">
          Loading priorities and review…
        </div>
      );
    }

    if (loadError || !bundle) {
      return (
        <div className="rounded-[6px] border border-[#FECACA] bg-white p-6">
          <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loadError || 'Fest setup could not be loaded.'}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadReview(activeFestId)}
            className="mt-4 h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Retry
          </button>
        </div>
      );
    }

    const { festDetails, priorities, venues, blueprintFileName, hasBlueprintFile } = bundle;
    const days = diffDaysInclusive(festDetails.startDate, festDetails.endDate);
    const totalCap = venues.reduce((sum, v) => sum + v.capacity, 0);

    const missingItems: Array<{
      id: string;
      label: string;
      status: string;
      tone: 'amber' | 'red' | 'green';
      linkText: string;
      to: string;
    }> = [];

    if (venues.length === 0) {
      missingItems.push({
        id: 'm-no-venues',
        label: 'No campus venues mapped yet',
        status: 'Missing',
        tone: 'amber',
        linkText: 'Edit blueprint',
        to: '/setup/blueprint',
      });
    }

    for (const v of venues) {
      if (v.powerPoints === 0) {
        missingItems.push({
          id: `m-power-${v.id}`,
          label: `Power points missing for ${v.name}`,
          status: 'Missing',
          tone: 'amber',
          linkText: 'Edit blueprint',
          to: '/setup/blueprint',
        });
      }
      if (v.status === 'Problem') {
        missingItems.push({
          id: `m-prob-${v.id}`,
          label: `${v.name}: ${v.problemNote || 'Power or venue issue flagged'}`,
          status: 'Problem',
          tone: 'red',
          linkText: 'View map',
          to: '/campus-map',
        });
      }
    }

    if (festDetails.reserveBelowFloor) {
      missingItems.push({
        id: 'm-reserve',
        label: `Backup reserve below 10% target (${formatINR(festDetails.backupReserveTarget)} vs ${formatINR(festDetails.minReserve)})`,
        status: 'Warning',
        tone: 'amber',
        linkText: 'Edit details',
        to: '/setup/details',
      });
    }

    if (!hasBlueprintFile) {
      missingItems.push({
        id: 'm-blueprint',
        label: 'Blueprint file not uploaded yet',
        status: 'Optional',
        tone: 'amber',
        linkText: 'Upload file',
        to: '/setup/blueprint',
      });
    }

    const handleGenerate = () => {
      showToast(`Plan ready for ${festDetails.name}.`, 'green');
      navigate('/');
    };

    return (
      <>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Rank priorities */}
          <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4 lg:col-span-7">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-[#111827]">Priority ranking</h2>
              {savingOrder && <span className="text-[12px] text-[#6B7280]">Saving…</span>}
            </div>
            <p className="mt-1 text-[13px] text-[#6B7280]">
              1 is highest priority. Reorder to guide budget allocation.
            </p>

            <ol className="mt-4 space-y-2">
              {priorities.map((item, idx) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-[6px] border border-[#E5E7EB] bg-white px-3 py-3"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <GripVertical className="h-4 w-4 shrink-0 text-[#9CA3AF]" />
                    <span className="w-5 shrink-0 text-center text-[14px] font-semibold text-[#1F4FD8] tabular-nums">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[14px] font-semibold text-[#111827]">{item.label}</div>
                      <div className="truncate text-[13px] text-[#6B7280]">{item.description}</div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0 || savingOrder}
                      onClick={() => void moveItem(idx, -1)}
                      aria-label={`Move ${item.label} up`}
                      className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F3F4F6] disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === priorities.length - 1 || savingOrder}
                      onClick={() => void moveItem(idx, 1)}
                      aria-label={`Move ${item.label} down`}
                      className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F3F4F6] disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          {/* Right: Missing info + Summary */}
          <div className="space-y-4 lg:col-span-5">
            <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-[14px] font-semibold text-[#111827]">Missing information</h2>
                <StatusBadge
                  label={
                    missingItems.length === 0
                      ? 'All clear'
                      : `${missingItems.length} item${missingItems.length === 1 ? '' : 's'}`
                  }
                  tone={
                    missingItems.some((m) => m.tone === 'red')
                      ? 'red'
                      : missingItems.length > 0
                      ? 'amber'
                      : 'green'
                  }
                />
              </div>

              {missingItems.length === 0 ? (
                <p className="mt-3 text-[13px] text-[#166534]">
                  All core details, blueprint file, venues, and reserve floor are complete.
                </p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {missingItems.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between gap-3 rounded-[6px] border border-[#E5E7EB] bg-white px-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[#111827]">{m.label}</p>
                        <div className="mt-1.5">
                          <StatusBadge label={m.status} tone={m.tone} />
                        </div>
                      </div>
                      <Link
                        to={m.to}
                        className="shrink-0 text-[13px] font-medium text-[#1F4FD8] hover:underline"
                      >
                        {m.linkText}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <h2 className="text-[14px] font-semibold text-[#111827]">Summary of entries</h2>
              <dl className="mt-3 divide-y divide-[#E5E7EB] text-[13px]">
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Fest name</dt>
                  <dd className="font-medium text-[#111827]">{festDetails.name}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Type</dt>
                  <dd className="font-medium text-[#111827]">{festDetails.type}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Dates</dt>
                  <dd className="font-medium text-[#111827] tabular-nums">
                    {formatFestDateRange(festDetails.startDate, festDetails.endDate)} ({days} days)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Expected crowd</dt>
                  <dd className="font-medium text-[#111827] tabular-nums">
                    {formatINRPlain(festDetails.expectedCrowd)} students
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Total budget</dt>
                  <dd className="font-medium text-[#111827] tabular-nums">
                    {formatINR(festDetails.totalBudget)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Venues mapped</dt>
                  <dd className="font-medium text-[#111827] tabular-nums">
                    {venues.length} venue{venues.length === 1 ? '' : 's'} ({formatINRPlain(totalCap)}{' '}
                    total capacity)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Blueprint file</dt>
                  <dd className="flex items-center gap-2 font-medium text-[#111827]">
                    <span>{blueprintFileName || 'Not uploaded'}</span>
                    <StatusBadge
                      label={hasBlueprintFile ? 'Ready' : 'Pending'}
                      tone={hasBlueprintFile ? 'green' : 'amber'}
                    />
                  </dd>
                </div>
              </dl>
            </section>
          </div>
        </div>

        {/* Bottom action bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#E5E7EB] bg-white px-5 py-4">
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/setup/blueprint')}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Back
            </button>
            <span className="text-[13px] text-[#92400E]">
              You can generate a draft now and fix missing items later.
            </span>
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            className="h-9 rounded-[6px] bg-[#1F4FD8] px-5 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Generate Plan
          </button>
        </div>
      </>
    );
  };

  return (
    <AppShell
      title="Fest setup"
      headerRight={<span className="text-[13px] text-[#6B7280] tabular-nums">Step 3 of 3</span>}
    >
      <div className="space-y-4">
        <SetupStepper currentStep={3} />
        {renderContent()}
      </div>
    </AppShell>
  );
}
