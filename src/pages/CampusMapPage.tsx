import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertCircle, Minus, Plus } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import { fetchScheduleSlotsApi, type ApiScheduleSlot } from '../data/scheduleApi';
import { fetchVenuesApi, updateVenueApi, type ApiVenue } from '../data/setupApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type { VenueStatus } from '../types/fest';
import { APP_TODAY_LABEL, formatINRPlain } from '../utils/format';

function venueTone(status: VenueStatus) {
  if (status === 'Ready') return 'green';
  if (status === 'Setup') return 'amber';
  return 'red';
}

function formatHour(h: number): string {
  if (h === 12) return '12:00 PM';
  if (h > 12) return `${h - 12}:00 PM`;
  return `${h}:00 AM`;
}

export function CampusMapPage() {
  const { activeFestId } = useAuth();
  const { syncVenues, showToast } = useFest();
  const navigate = useNavigate();

  const [venues, setVenues] = useState<ApiVenue[]>([]);
  const [day1Slots, setDay1Slots] = useState<ApiScheduleSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [filter, setFilter] = useState<'all' | VenueStatus>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<VenueStatus>('Ready');
  const [problemNote, setProblemNote] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);

  const loadMapData = useCallback(async (festId: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const [venuesRes, slotsRes] = await Promise.all([
        fetchVenuesApi(festId),
        fetchScheduleSlotsApi(festId, 1),
      ]);
      setVenues(venuesRes.venues);
      setDay1Slots(slotsRes.slots);
      syncVenues(venuesRes.venues);
      setSelectedId((prev) =>
        prev && venuesRes.venues.some((v) => v.id === prev)
          ? prev
          : venuesRes.venues[0]?.id ?? null
      );
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Unable to load campus map.');
    } finally {
      setLoading(false);
    }
  }, [syncVenues]);

  useEffect(() => {
    if (!activeFestId) {
      setLoading(false);
      return;
    }
    void loadMapData(activeFestId);
  }, [activeFestId, loadMapData]);

  const selected = venues.find((v) => v.id === selectedId) || venues[0] || null;
  const readyCount = venues.filter((v) => v.status === 'Ready').length;
  const setupCount = venues.filter((v) => v.status === 'Setup').length;
  const problemCount = venues.filter((v) => v.status === 'Problem').length;
  const isVisible = (status: VenueStatus) => filter === 'all' || filter === status;

  const getVenueSlotInfo = (venueId: string) => {
    const slots = day1Slots
      .filter((s) => s.venueId === venueId && !s.clash)
      .sort((a, b) => a.startHour - b.startHour);
    const current = slots[0];
    const next = slots[1];
    return {
      currentEvent: current ? current.title : 'No Day 1 slot scheduled',
      eventTime: current
        ? `Day 1 · ${formatHour(current.startHour)} - ${formatHour(current.endHour)}`
        : '—',
      nextEvent: next ? `${next.title} (${formatHour(next.startHour)})` : 'None queued',
    };
  };

  const handleSaveStatus = async () => {
    if (!activeFestId || !selected || savingStatus) return;
    setSavingStatus(true);
    try {
      const { venue } = await updateVenueApi(activeFestId, selected.id, {
        status: nextStatus,
        problemNote: nextStatus === 'Problem' ? problemNote : null,
      });
      const updated = venues.map((v) => (v.id === venue.id ? venue : v));
      setVenues(updated);
      syncVenues(updated);
      setStatusModalOpen(false);
      showToast(
        `Venue status set to ${nextStatus}.`,
        nextStatus === 'Problem' ? 'red' : nextStatus === 'Setup' ? 'amber' : 'green'
      );
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Failed to update venue status.', 'red');
    } finally {
      setSavingStatus(false);
    }
  };

  const renderBody = () => {
    if (!activeFestId) {
      return (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <h2 className="text-[15px] font-semibold text-[#111827]">No active fest</h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Create a fest in Fest Setup before viewing the campus map.
          </p>
          <Link
            to="/setup/details"
            className="mt-4 inline-flex h-9 items-center rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Go to Fest Setup
          </Link>
        </div>
      );
    }

    if (loading) {
      return (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center text-[13px] text-[#6B7280]">
          Loading campus map…
        </div>
      );
    }

    if (loadError) {
      return (
        <div className="rounded-[6px] border border-[#FECACA] bg-white p-6">
          <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadMapData(activeFestId)}
            className="mt-4 h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Retry
          </button>
        </div>
      );
    }

    if (venues.length === 0 || !selected) {
      return (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <h2 className="text-[15px] font-semibold text-[#111827]">No venues mapped yet</h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Add campus venues in Step 2 (Campus blueprint) to view and manage them here.
          </p>
          <Link
            to="/setup/blueprint"
            className="mt-4 inline-flex h-9 items-center rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Open Campus blueprint
          </Link>
        </div>
      );
    }

    const slotInfo = getVenueSlotInfo(selected.id);

    return (
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Left: Dynamic Blueprint + Venue Quick-List */}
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
                className="relative mx-auto h-[380px] min-w-[560px] rounded-[6px] border border-dashed border-[#9CA3AF] p-4 transition-transform"
                style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}
              >
                {/* Gate labels on outer boundary */}
                <span className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 rounded-[4px] border border-[#D1D5DB] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#374151]">
                  Gate 2 (North)
                </span>
                <span className="absolute -bottom-3 left-12 z-10 rounded-[4px] border border-[#D1D5DB] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#374151]">
                  Gate 1 (Main Entry)
                </span>
                <span className="absolute -bottom-3 right-12 z-10 rounded-[4px] border border-[#D1D5DB] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#374151]">
                  Gate 3 (Emergency Exit)
                </span>

                {/* Flat schematic walkway lines behind venue boxes */}
                <div className="pointer-events-none absolute inset-x-10 top-1/2 z-0 h-px bg-[#D1D5DB]" />
                <div className="pointer-events-none absolute inset-y-8 left-1/2 z-0 w-px bg-[#D1D5DB]" />

                {/* Venues rendered dynamically from the unified venues table */}
                {venues.map((v) => {
                  const isSelected = selected.id === v.id;
                  const dim = !isVisible(v.status);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedId(v.id)}
                      className={`absolute z-10 flex flex-col justify-between rounded-[6px] border p-3 text-left transition-colors ${
                        isSelected
                          ? 'border-2 border-[#1F4FD8] bg-[#EEF2FF]'
                          : 'border-[#9CA3AF] bg-white hover:border-[#1F4FD8]'
                      } ${dim ? 'opacity-35' : ''}`}
                      style={{
                        left: `${v.x}%`,
                        top: `${v.y}%`,
                        width: `${v.w}%`,
                        height: `${v.h}%`,
                      }}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="truncate text-[13px] font-semibold leading-4 text-[#111827]">
                          {v.name}
                        </span>
                        <StatusBadge label={v.status} tone={venueTone(v.status)} />
                      </div>
                      <div className="text-[12px] text-[#4B5563] tabular-nums">
                        {formatINRPlain(v.capacity)} cap · {v.type}
                      </div>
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
                })}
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
                    {venues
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
              <dd className="text-right font-medium text-[#111827]">
                {selected.exitsDetail || `${selected.exits} exits`}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Power points</dt>
              <dd className="text-right font-medium text-[#111827]">
                {selected.powerPointsDetail || `${selected.powerPoints} points`}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Current event</dt>
              <dd className="text-right font-medium text-[#111827]">{slotInfo.currentEvent}</dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Event time</dt>
              <dd className="text-right font-medium text-[#111827] tabular-nums">
                {slotInfo.eventTime}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Team lead</dt>
              <dd className="text-right font-medium text-[#111827] tabular-nums">
                {selected.teamLeadName || 'Unassigned'}
                {selected.teamLeadPhone && (
                  <div className="text-[12px] font-normal text-[#6B7280]">
                    {selected.teamLeadPhone}
                  </div>
                )}
              </dd>
            </div>
            <div className="flex items-start justify-between gap-4 py-2.5">
              <dt className="shrink-0 text-[#6B7280]">Next event</dt>
              <dd className="text-right font-medium text-[#111827]">{slotInfo.nextEvent}</dd>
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
      {renderBody()}

      {/* Update Status Modal */}
      <Modal
        open={statusModalOpen && Boolean(selected)}
        title={selected ? `Update status: ${selected.name}` : ''}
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
              disabled={savingStatus}
              onClick={() => void handleSaveStatus()}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              {savingStatus ? 'Saving…' : 'Save status'}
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
