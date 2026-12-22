import { Link, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { SetupStepper } from '../components/SetupStepper';
import { StatusBadge } from '../components/StatusBadge';
import { useFest } from '../state/FestContext';
import { diffDaysInclusive, formatFestDateRange, formatINR, formatINRPlain } from '../utils/format';

export function PrioritiesReviewPage() {
  const { state, reorderPriorities, showToast } = useFest();
  const navigate = useNavigate();

  const moveItem = (index: number, direction: -1 | 1) => {
    const nextIdx = index + direction;
    if (nextIdx < 0 || nextIdx >= state.priorities.length) return;
    const copy = [...state.priorities];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    reorderPriorities(copy);
  };

  const days = diffDaysInclusive(state.festDetails.startDate, state.festDetails.endDate);
  const minReserve = Math.round(state.festDetails.totalBudget * 0.1);
  const mappedCount = state.setupVenues.length > 0 ? state.setupVenues.length : state.mapVenues.length;
  const totalCap =
    state.setupVenues.length > 0
      ? state.setupVenues.reduce((sum, v) => sum + v.capacity, 0)
      : state.mapVenues.reduce((sum, v) => sum + v.capacity, 0);

  const missingItems = [
    {
      id: 'm1',
      label: 'Power load limit missing for Main Ground',
      status: 'Missing' as const,
      tone: 'amber' as const,
      linkText: 'Edit blueprint',
      to: '/setup/blueprint',
    },
    ...(state.festDetails.backupReserveTarget < minReserve
      ? [
          {
            id: 'm2',
            label: `Backup reserve below 10% target (${formatINR(state.festDetails.backupReserveTarget)})`,
            status: 'Error' as const,
            tone: 'red' as const,
            linkText: 'Edit details',
            to: '/setup/details',
          },
        ]
      : []),
    {
      id: 'm3',
      label: 'Overnight campus access approval pending',
      status: 'Pending' as const,
      tone: 'amber' as const,
      linkText: 'View risks',
      to: '/risks',
    },
  ];

  const handleGenerate = () => {
    showToast(`Plan generated for ${state.festDetails.name}.`, 'green');
    navigate('/');
  };

  return (
    <AppShell
      title="Fest setup"
      headerRight={<span className="text-[13px] text-[#6B7280] tabular-nums">Step 3 of 3</span>}
    >
      <div className="space-y-4">
        <SetupStepper currentStep={3} />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left: Rank priorities */}
          <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4 lg:col-span-7">
            <h2 className="text-[14px] font-semibold text-[#111827]">Priority ranking</h2>
            <p className="mt-1 text-[13px] text-[#6B7280]">
              1 is highest priority. Reorder to guide budget allocation.
            </p>

            <ol className="mt-4 space-y-2">
              {state.priorities.map((item, idx) => (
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
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      aria-label={`Move ${item.label} up`}
                      className="flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F3F4F6] disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === state.priorities.length - 1}
                      onClick={() => moveItem(idx, 1)}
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
                  label={`${missingItems.length} item${missingItems.length === 1 ? '' : 's'}`}
                  tone={missingItems.some((m) => m.tone === 'red') ? 'amber' : 'green'}
                />
              </div>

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
            </section>

            <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
              <h2 className="text-[14px] font-semibold text-[#111827]">Summary of entries</h2>
              <dl className="mt-3 divide-y divide-[#E5E7EB] text-[13px]">
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Fest name</dt>
                  <dd className="font-medium text-[#111827]">{state.festDetails.name}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Type</dt>
                  <dd className="font-medium text-[#111827]">{state.festDetails.type}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Dates</dt>
                  <dd className="font-medium text-[#111827] tabular-nums">
                    {formatFestDateRange(state.festDetails.startDate, state.festDetails.endDate)} 2027 ({days} days)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Expected crowd</dt>
                  <dd className="font-medium text-[#111827] tabular-nums">
                    {formatINRPlain(state.festDetails.expectedCrowd)} students
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Total budget</dt>
                  <dd className="font-medium text-[#111827] tabular-nums">
                    {formatINR(state.festDetails.totalBudget)}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Venues mapped</dt>
                  <dd className="font-medium text-[#111827] tabular-nums">
                    {mappedCount} venues ({formatINRPlain(totalCap)} total capacity)
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-[#6B7280]">Blueprint file</dt>
                  <dd className="flex items-center gap-2 font-medium text-[#111827]">
                    <span>{state.blueprintFileName || 'campus-map-v2.pdf'}</span>
                    <StatusBadge label="Ready" tone="green" />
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
      </div>
    </AppShell>
  );
}
