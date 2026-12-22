import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  Minus,
  Phone,
  Plus,
  RotateCcw,
  Search,
} from 'lucide-react';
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

const STATUS_META: Record<
  VenueStatus,
  {
    label: string;
    note: string;
    tone: 'green' | 'amber' | 'red';
    boxIdle: string;
    boxSelected: string;
    dot: string;
  }
> = {
  Ready: {
    label: 'Ready',
    note: 'Open and safe to use',
    tone: 'green',
    boxIdle: 'border-[#86EFAC] bg-[#F0FDF4]/60 hover:border-[#16A34A]',
    boxSelected: 'border-2 border-[#1F4FD8] bg-[#EEF2FF] ring-2 ring-[#1F4FD8]/20',
    dot: 'bg-[#16A34A]',
  },
  Setup: {
    label: 'Setting up',
    note: 'Work is in progress',
    tone: 'amber',
    boxIdle: 'border-[#FCD34D] bg-[#FFFBEB]/70 hover:border-[#D97706]',
    boxSelected: 'border-2 border-[#1F4FD8] bg-[#EEF2FF] ring-2 ring-[#1F4FD8]/20',
    dot: 'bg-[#D97706]',
  },
  Problem: {
    label: 'Problem',
    note: 'Needs attention now',
    tone: 'red',
    boxIdle: 'border-[#FCA5A5] bg-[#FEF2F2]/80 hover:border-[#DC2626]',
    boxSelected: 'border-2 border-[#DC2626] bg-[#FEF2F2] ring-2 ring-[#DC2626]/20',
    dot: 'bg-[#DC2626]',
  },
};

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
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(100);
  const [statusModalOpen, setStatusModalOpen] = useState(false);
  const [nextStatus, setNextStatus] = useState<VenueStatus>('Ready');
  const [problemNote, setProblemNote] = useState('');
  const [savingStatus, setSavingStatus] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  const loadMapData = useCallback(
    async (festId: string) => {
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
    },
    [syncVenues]
  );

  useEffect(() => {
    if (!activeFestId) {
      setLoading(false);
      return;
    }
    void loadMapData(activeFestId);
  }, [activeFestId, loadMapData]);

  const selected = venues.find((v) => v.id === selectedId) || venues[0] || null;

  const counts = useMemo(() => {
    let ready = 0;
    let setup = 0;
    let problem = 0;
    let totalCapacity = 0;
    for (const v of venues) {
      totalCapacity += v.capacity;
      if (v.status === 'Ready') ready += 1;
      else if (v.status === 'Setup') setup += 1;
      else problem += 1;
    }
    return { ready, setup, problem, totalCapacity };
  }, [venues]);

  const visibleVenues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return venues.filter((v) => {
      if (filter !== 'all' && v.status !== filter) return false;
      if (
        q &&
        !v.name.toLowerCase().includes(q) &&
        !v.type.toLowerCase().includes(q) &&
        !(v.teamLeadName || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [venues, filter, searchQuery]);

  const isHighlightedOnMap = (id: string, status: VenueStatus) => {
    if (filter !== 'all' && filter !== status) return false;
    if (searchQuery.trim()) {
      return visibleVenues.some((v) => v.id === id);
    }
    return true;
  };

  const getVenueSlotInfo = (venueId: string) => {
    const allForVenue = day1Slots.filter((s) => s.venueId === venueId);
    const clashes = allForVenue.filter((s) => s.clash).length;
    const slots = allForVenue.filter((s) => !s.clash).sort((a, b) => a.startHour - b.startHour);
    const current = slots[0];
    const next = slots[1];
    return {
      totalSlots: allForVenue.length,
      clashes,
      currentEvent: current ? current.title : 'No Day 1 slot scheduled',
      eventTime: current
        ? `Day 1 · ${formatHour(current.startHour)} - ${formatHour(current.endHour)}`
        : '—',
      nextEvent: next ? `${next.title} (${formatHour(next.startHour)})` : 'None queued',
    };
  };

  const handleCopyPhone = async (phone: string) => {
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedPhone(true);
      showToast('Phone number copied.', 'green');
      window.setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      showToast(`Phone: ${phone}`, 'neutral');
    }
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
        `Venue status set to ${STATUS_META[nextStatus].label}.`,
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
    const selectedMeta = STATUS_META[selected.status];

    return (
      <div className="space-y-4">
        <p className="text-[13px] text-[#4B5563]">
          Click any venue on the map or in the list below to check exits, power points, who is in
          charge, and update its status.
        </p>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Left: Dynamic Blueprint + Venue Quick-List */}
          <div className="space-y-4 xl:col-span-8">
            <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
              {/* Filter & Zoom Toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] px-4 py-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(['all', 'Ready', 'Setup', 'Problem'] as const).map((f) => {
                    const label =
                      f === 'all'
                        ? `All venues (${venues.length})`
                        : f === 'Setup'
                          ? `Setting up (${counts.setup})`
                          : f === 'Ready'
                            ? `Ready (${counts.ready})`
                            : `Problem (${counts.problem})`;
                    return (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setFilter(f)}
                        className={`h-8 rounded-[6px] border px-3 text-[12px] font-medium transition-colors ${
                          filter === f
                            ? 'border-[#1F4FD8] bg-[#1F4FD8] text-white'
                            : 'border-[#D1D5DB] bg-white text-[#374151] hover:bg-[#F3F4F6]'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1.5 text-[13px] text-[#4B5563] tabular-nums">
                  <button
                    type="button"
                    aria-label="Zoom out"
                    onClick={() => setZoom((z) => Math.max(85, z - 5))}
                    className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6]"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <span className="w-11 text-center text-[12px] font-medium">{zoom}%</span>
                  <button
                    type="button"
                    aria-label="Zoom in"
                    onClick={() => setZoom((z) => Math.min(115, z + 5))}
                    className="flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#D1D5DB] bg-white hover:bg-[#F3F4F6]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  {zoom !== 100 && (
                    <button
                      type="button"
                      onClick={() => setZoom(100)}
                      aria-label="Reset zoom to 100%"
                      title="Reset zoom"
                      className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-[#D1D5DB] bg-white px-2 text-[12px] font-medium hover:bg-[#F3F4F6]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Reset
                    </button>
                  )}
                </div>
              </div>

              {/* Blueprint Canvas */}
              <div className="drafting-line-grid overflow-x-auto p-6">
                <div
                  className="relative mx-auto h-[380px] min-w-[560px] rounded-[6px] border border-dashed border-[#9CA3AF] p-4 transition-transform"
                  style={{
                    transform: `scale(${zoom / 100})`,
                    transformOrigin: 'top center',
                    marginBottom: zoom > 100 ? `${(zoom - 100) * 3}px` : undefined,
                  }}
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
                    const meta = STATUS_META[v.status];
                    const isSelected = selected.id === v.id;
                    const visible = isHighlightedOnMap(v.id, v.status);
                    const hasClash = day1Slots.some((s) => s.venueId === v.id && s.clash);
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => setSelectedId(v.id)}
                        aria-pressed={isSelected}
                        className={`absolute z-10 flex flex-col justify-between rounded-[6px] border p-3 text-left transition-all ${
                          isSelected ? meta.boxSelected : meta.boxIdle
                        } ${visible ? '' : 'opacity-30'}`}
                        style={{
                          left: `${v.x}%`,
                          top: `${v.y}%`,
                          width: `${v.w}%`,
                          height: `${v.h}%`,
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <span className="block truncate text-[13px] font-semibold leading-4 text-[#111827]">
                              {v.name}
                            </span>
                            <span className="text-[11px] text-[#4B5563]">{v.type}</span>
                          </div>
                          <StatusBadge label={meta.label} tone={meta.tone} />
                        </div>

                        <div>
                          {hasClash && (
                            <div className="mb-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#B91C1C]">
                              <AlertTriangle className="h-3 w-3 shrink-0" />
                              Schedule clash
                            </div>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-1 text-[12px] text-[#374151] tabular-nums">
                            <span>{formatINRPlain(v.capacity)} people</span>
                            <span>{v.exits} exits</span>
                          </div>
                        </div>

                        <span
                          className="absolute -bottom-1 left-6 h-2 w-2 rounded-[1px] bg-[#374151]"
                          title="Exit"
                          aria-hidden="true"
                        />
                        <span
                          className="absolute -right-1 top-6 h-2 w-2 rounded-[1px] bg-[#374151]"
                          title="Exit"
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Plain-English Map Legend */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2 text-[12px] text-[#4B5563]">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#16A34A]" />
                    Ready
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#D97706]" />
                    Setting up
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#DC2626]" />
                    Problem
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-[1px] bg-[#374151]" />
                    Exit door
                  </span>
                </div>
                <span className="tabular-nums">
                  Total capacity:{' '}
                  <strong className="font-semibold text-[#111827]">
                    {formatINRPlain(counts.totalCapacity)}
                  </strong>{' '}
                  people
                </span>
              </div>

              {/* Searchable venue quick-list table */}
              <div className="border-t border-[#E5E7EB]">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <h2 className="text-[13px] font-semibold text-[#111827]">All venues</h2>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Find venue or team lead..."
                      aria-label="Search venues"
                      className="h-8 w-[210px] rounded-[6px] border border-[#D1D5DB] bg-[#F9FAFB] pl-8 pr-2.5 text-[12px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#1F4FD8] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[13px]">
                    <thead>
                      <tr className="border-y border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                        <th className="px-4 py-2">Venue</th>
                        <th className="px-3 py-2">Indoor / Outdoor</th>
                        <th className="px-3 py-2">In charge</th>
                        <th className="px-3 py-2 text-right">Capacity</th>
                        <th className="px-3 py-2 text-right">Exits</th>
                        <th className="px-4 py-2 text-right">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E5E7EB]">
                      {visibleVenues.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="px-4 py-6 text-center text-[13px] text-[#6B7280]"
                          >
                            No venues match your filter.{' '}
                            <button
                              type="button"
                              onClick={() => {
                                setFilter('all');
                                setSearchQuery('');
                              }}
                              className="font-medium text-[#1F4FD8] hover:underline"
                            >
                              Show all venues
                            </button>
                          </td>
                        </tr>
                      ) : (
                        visibleVenues.map((v) => (
                          <tr
                            key={v.id}
                            onClick={() => setSelectedId(v.id)}
                            className={`cursor-pointer ${
                              selected.id === v.id ? 'bg-[#EEF2FF]/70' : 'hover:bg-[#F7F8FA]'
                            }`}
                          >
                            <td className="px-4 py-2.5 font-semibold text-[#111827]">{v.name}</td>
                            <td className="px-3 py-2.5 text-[#4B5563]">{v.type}</td>
                            <td className="px-3 py-2.5 text-[#4B5563]">
                              {v.teamLeadName || 'Unassigned'}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-[#111827]">
                              {formatINRPlain(v.capacity)}
                            </td>
                            <td className="px-3 py-2.5 text-right tabular-nums text-[#111827]">
                              {v.exits}
                            </td>
                            <td className="px-4 py-2.5 text-right">
                              <StatusBadge
                                label={STATUS_META[v.status].label}
                                tone={STATUS_META[v.status].tone}
                              />
                            </td>
                          </tr>
                        ))
                      )}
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
                  {selected.type} venue · {selectedMeta.note}
                </p>
              </div>
              <StatusBadge label={selectedMeta.label} tone={selectedMeta.tone} />
            </div>

            {selected.status === 'Problem' && selected.problemNote && (
              <div className="mt-4 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-[13px] leading-5 text-[#B91C1C]">
                <strong className="font-semibold">Issue to fix:</strong> {selected.problemNote}
              </div>
            )}

            {slotInfo.clashes > 0 && (
              <div className="mt-3 flex items-center justify-between gap-2 rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[12px] text-[#92400E]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {slotInfo.clashes} overlapping{' '}
                  {slotInfo.clashes === 1 ? 'booking' : 'bookings'} on Day 1
                </span>
                <button
                  type="button"
                  onClick={() => navigate('/schedule')}
                  className="shrink-0 font-semibold text-[#1F4FD8] hover:underline"
                >
                  Fix
                </button>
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
                <dt className="shrink-0 text-[#6B7280]">Day 1 slots</dt>
                <dd className="text-right font-medium text-[#111827] tabular-nums">
                  {slotInfo.totalSlots} {slotInfo.totalSlots === 1 ? 'slot' : 'slots'} booked
                </dd>
              </div>
              <div className="flex items-start justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-[#6B7280]">In charge</dt>
                <dd className="text-right font-medium text-[#111827] tabular-nums">
                  <div>{selected.teamLeadName || 'Unassigned'}</div>
                  {selected.teamLeadPhone && (
                    <div className="mt-1 flex items-center justify-end gap-2 text-[12px] font-normal">
                      <a
                        href={`tel:${selected.teamLeadPhone}`}
                        className="inline-flex items-center gap-1 text-[#1F4FD8] hover:underline"
                      >
                        <Phone className="h-3 w-3" />
                        {selected.teamLeadPhone}
                      </a>
                      <button
                        type="button"
                        onClick={() => void handleCopyPhone(selected.teamLeadPhone!)}
                        title="Copy phone number"
                        aria-label={`Copy phone number for ${selected.teamLeadName || 'team lead'}`}
                        className="inline-flex items-center rounded p-1 text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
                      >
                        {copiedPhone ? (
                          <Check className="h-3 w-3 text-[#16A34A]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                      </button>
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
      </div>
    );
  };

  return (
    <AppShell
      title="Campus map"
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <button type="button" onClick={() => setFilter(filter === 'Ready' ? 'all' : 'Ready')}>
            <StatusBadge label={`Ready (${counts.ready})`} tone="green" />
          </button>
          <button type="button" onClick={() => setFilter(filter === 'Setup' ? 'all' : 'Setup')}>
            <StatusBadge label={`Setting up (${counts.setup})`} tone="amber" />
          </button>
          <button type="button" onClick={() => setFilter(filter === 'Problem' ? 'all' : 'Problem')}>
            <StatusBadge label={`Problem (${counts.problem})`} tone="red" />
          </button>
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
          <p className="text-[13px] text-[#4B5563]">Choose the current condition of this venue:</p>
          <div className="space-y-2">
            {(['Ready', 'Setup', 'Problem'] as VenueStatus[]).map((s) => {
              const meta = STATUS_META[s];
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setNextStatus(s)}
                  className={`flex w-full items-center justify-between rounded-[6px] border px-3.5 py-2.5 text-left transition-colors ${
                    nextStatus === s
                      ? 'border-[#1F4FD8] bg-[#EEF2FF]'
                      : 'border-[#D1D5DB] bg-white hover:bg-[#F7F8FA]'
                  }`}
                >
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-[#111827]">
                    <span className={`h-2.5 w-2.5 rounded-full ${meta.dot}`} />
                    {meta.label}
                  </span>
                  <span className="text-[12px] text-[#6B7280]">{meta.note}</span>
                </button>
              );
            })}
          </div>
          {nextStatus === 'Problem' && (
            <div className="pt-1">
              <label htmlFor="prob-note" className="block text-[13px] font-medium text-[#111827]">
                What is the issue?
              </label>
              <textarea
                id="prob-note"
                rows={3}
                value={problemNote}
                onChange={(e) => setProblemNote(e.target.value)}
                placeholder="Describe the problem and what needs to be done..."
                className="mt-1 w-full rounded-[6px] border border-[#D1D5DB] p-2.5 text-[13px] focus:border-[#1F4FD8] focus:outline-none"
              />
            </div>
          )}
        </div>
      </Modal>
    </AppShell>
  );
}
