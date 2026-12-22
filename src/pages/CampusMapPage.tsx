import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Minus, Plus } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useFest } from '../state/FestContext';
import type { VenueStatus } from '../types/fest';
import { APP_TODAY_LABEL, formatINRPlain } from '../utils/format';

function venueTone(status: VenueStatus) {
  if (status === 'Ready') return 'green';
  if (status === 'Setup') return 'amber';
  return 'red';
}

export function CampusMapPage() {
  const { state, updateMapVenueStatus } = useFest();
  const navigate = useNavigate();

  const [filter, setFilter] = useState<'all' | VenueStatus>('all');
  const [selectedId, setSelectedId] = useState('main-ground');
  const [zoom, setZoom] = useState(100);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<VenueStatus>('Ready');
  const [problemNote, setProblemNote] = useState('');

  const selected = state.mapVenues.find((v) => v.id === selectedId) || state.mapVenues[0];
  const readyCount = state.mapVenues.filter((v) => v.status === 'Ready').length;
  const setupCount = state.mapVenues.filter((v) => v.status === 'Setup').length;
  const problemCount = state.mapVenues.filter((v) => v.status === 'Problem').length;

  const isVisible = (status: VenueStatus) => filter === 'all' || filter === status;
  const venueById = (id: string) => state.mapVenues.find((v) => v.id === id)!;

  const renderVenueBox = (id: string, className = '') => {
    const v = venueById(id);
    if (!v) return null;
    const isSelected = selected.id === v.id;
    const dim = !isVisible(v.status);
    return (
      <button
        key={v.id}
        type="button"
        onClick={() => setSelectedId(v.id)}
        className={`relative z-10 flex flex-col justify-between rounded-[6px] border p-3 text-left transition-colors ${
          isSelected
            ? 'border-2 border-[#1F4FD8] bg-[#EEF2FF]'
            : 'border-[#9CA3AF] bg-white hover:border-[#1F4FD8]'
        } ${dim ? 'opacity-35' : ''} ${className}`}
      >
        <div className="flex items-start justify-between gap-2">
          <span className="text-[13px] font-semibold leading-4 text-[#111827]">{v.name}</span>
          <StatusBadge label={v.status} tone={venueTone(v.status)} />
        </div>
        <div className="mt-4 text-[12px] text-[#4B5563] tabular-nums">
          {formatINRPlain(v.capacity)} cap · {v.type}
        </div>
        {/* Subtle exit markers */}
        <span
          className="absolute -bottom-1 left-6 h-2 w-2 rounded-[1px] bg-[#374151]"
          aria-hidden="true"
        />
        <span
          className="absolute -right-1 top-6 h-2 w-2 rounded-[1px] bg-[#374151]"
          aria-hidden="true"
        />
      </button>
    );
  };

  return (
    <AppShell
      title="Campus map"
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <StatusBadge label={`Ready (${readyCount})`} tone="green" />
          <StatusBadge label={`Setup (${setupCount})`} tone="amber" />
          <StatusBadge label={`Problem (${problemCount})`} tone="red" />
        </div>
      }
    >
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Blueprint + Venue Quick-List */}
        <div className="space-y-4 xl:col-span-8">
          <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {(['all', 'Ready', 'Setup', 'Problem'] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={`h-8 rounded-[6px] border px-3 text-[12px] font-medium ${
                      filter === f
                        ? 'border-[#1F4FD8] bg-[#1F4FD8] text-white'
                        : 'border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F3F4F6]'
                    }`}
                  >
                    {f === 'all' ? 'All venues' : f}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-1.5 text-[13px] text-[#4B5563] tabular-nums">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(85, z - 5))}
                  className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#D1D5DB] hover:bg-[#F3F4F6]"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-11 text-center">{zoom}%</span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(115, z + 5))}
                  className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#D1D5DB] hover:bg-[#F3F4F6]"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="drafting-line-grid overflow-x-auto p-5">
              <div
                className="relative mx-auto min-w-[560px] rounded-[6px] border border-dashed border-[#9CA3AF] p-6 transition-transform"
                style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}
              >
                {/* Gate labels on outer boundary */}
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-[4px] border border-[#D1D5DB] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#374151]">
                  Gate 2 (North)
                </span>
                <span className="absolute -bottom-3 left-12 rounded-[4px] border border-[#D1D5DB] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#374151]">
                  Gate 1 (Main Entry)
                </span>
                <span className="absolute -bottom-3 right-12 rounded-[4px] border border-[#D1D5DB] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#374151]">
                  Gate 3 (Emergency Exit)
                </span>

                {/* Flat schematic walkway lines behind venue boxes */}
                <div className="pointer-events-none absolute inset-x-10 top-1/2 z-0 h-px bg-[#D1D5DB]" />
                <div className="pointer-events-none absolute inset-y-8 left-1/2 z-0 w-px bg-[#D1D5DB]" />

                {/* Clean non-overlapping 3-row architectural layout */}
                <div className="relative z-10 grid grid-cols-12 gap-5">
                  <div className="col-span-5">{renderVenueBox('main-ground', 'min-h-[112px] w-full')}</div>
                  <div className="col-span-2" />
                  <div className="col-span-5">{renderVenueBox('auditorium', 'min-h-[100px] w-full')}</div>

                  <div className="col-span-4" />
                  <div className="col-span-4">{renderVenueBox('seminar-a', 'min-h-[78px] w-full')}</div>
                  <div className="col-span-4" />

                  <div className="col-span-5">{renderVenueBox('food-court', 'min-h-[96px] w-full')}</div>
                  <div className="col-span-2" />
                  <div className="col-span-5">{renderVenueBox('amphitheatre', 'min-h-[96px] w-full')}</div>
                </div>
              </div>
            </div>

            {/* Compact venue quick-list table */}
            <div className="border-t border-[#E5E7EB]">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                      <th className="px-4 py-2">Venue</th>
                      <th className="px-4 py-2">Type</th>
                      <th className="px-4 py-2 text-right">Capacity</th>
                      <th className="px-4 py-2 text-right">Exits</th>
                      <th className="px-4 py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {state.mapVenues
                      .filter((v) => isVisible(v.status))
                      .map((v) => (
                        <tr
                          key={v.id}
                          onClick={() => setSelectedId(v.id)}
                          className={`cursor-pointer ${
                            selected.id === v.id ? 'bg-[#EEF2FF]/70' : 'hover:bg-[#F7F8FA]'
                          }`}
                        >
                          <td className="px-4 py-2.5 font-semibold text-[#111827]">{v.name}</td>
                          <td className="px-4 py-2.5 text-[#4B5563]">{v.type}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#111827]">
                            {formatINRPlain(v.capacity)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-[#111827]">
                            {v.exits}
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <StatusBadge label={v.status} tone={venueTone(v.status)} />
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>

        {/* Right Side Panel */}
        <aside className="rounded-[6px] border border-[#E5E7EB] bg-white p-4 xl:col-span-4 xl:self-start">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-semibold text-[#111827]">{selected.name}</h2>
              <p className="mt-0.5 text-[12px] text-[#6B7280]">
                {selected.type} venue · Selected
              </p>
            </div>
            <StatusBadge label={selected.status} tone={venueTone(selected.status)} />
          </div>

          {selected.status === 'Problem' && selected.problemNote && (
            <div className="mt-4 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-[13px] leading-5 text-[#B91C1C]">
              <strong className="font-semibold">Problem:</strong> {selected.problemNote}
            </div>
          )}

          <dl className="mt-4 divide-y divide-[#E5E7EB] text-[13px]">
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Capacity</dt>
              <dd className="text-right font-medium text-[#111827] tabular-nums">
                {formatINRPlain(selected.capacity)} people
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Exits</dt>
              <dd className="text-right font-medium text-[#111827]">{selected.exitsDetail}</dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Power points</dt>
              <dd className="text-right font-medium text-[#111827]">{selected.powerPoints}</dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Current event</dt>
              <dd className="text-right font-medium text-[#111827]">{selected.currentEvent}</dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Event time</dt>
              <dd className="text-right font-medium text-[#111827] tabular-nums">
                {selected.eventTime}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Team lead</dt>
              <dd className="text-right font-medium text-[#111827] tabular-nums">
                {selected.teamLead}
                <div className="text-[12px] font-normal text-[#6B7280]">{selected.teamLeadPhone}</div>
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Next event</dt>
              <dd className="text-right font-medium text-[#111827]">{selected.nextEvent}</dd>
            </div>
          </dl>

          <div className="mt-5 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setNextStatus(selected.status);
                setProblemNote(selected.problemNote || '');
                setStatusModalOpen(true);
              }}
              className="h-9 rounded-[6px] bg-[#1F4FD8] text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Update status
            </button>
            <button
              type="button"
              onClick={() => navigate('/schedule')}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              View schedule
            </button>
          </div>
        </aside>
      </div>

      {/* Update Status Modal */}
      <Modal
        open={statusModalOpen}
        title={`Update status: ${selected.name}`}
        onClose={() => setStatusModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setStatusModalOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                updateMapVenueStatus(selected.id, nextStatus, problemNote);
                setStatusModalOpen(false);
              }}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Save status
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {(['Ready', 'Setup', 'Problem'] as VenueStatus[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setNextStatus(s)}
                className={`h-9 rounded-[6px] border text-[13px] font-medium ${
                  nextStatus === s
                    ? 'border-[#1F4FD8] bg-[#EEF2FF] text-[#1F4FD8]'
                    : 'border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F3F4F6]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          {nextStatus === 'Problem' && (
            <div>
              <label htmlFor="prob-note" className="block text-[13px] font-medium text-[#111827]">
                Problem details
              </label>
              <textarea
                id="prob-note"
                rows={3}
                value={problemNote}
                onChange={(e) => setProblemNote(e.target.value)}
                placeholder="Describe issue and required action..."
                className="mt-1 w-full rounded-[6px] border border-[#D1D5DB] p-2.5 text-[13px]"
              />
            </div>
          )}
        </div>
      </Modal>
    </AppShell>
  );
}
