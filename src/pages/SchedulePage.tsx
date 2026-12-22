import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  LayoutList,
  MapPin,
  Moon,
  Plus,
  Search,
  Sparkles,
  Sun,
  Sunrise,
  Trash2,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import {
  createScheduleSlotApi,
  deleteScheduleSlotApi,
  fetchScheduleSlotsApi,
  resolveScheduleSlotApi,
  type ApiScheduleSlot,
} from '../data/scheduleApi';
import { fetchVenuesApi, type ApiVenue } from '../data/setupApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type { ScheduleDay } from '../types/fest';
import { APP_TODAY_LABEL, formatINRPlain } from '../utils/format';

type ViewMode = 'agenda' | 'timeline';
type TypeFilter = 'all' | 'event' | 'setup' | 'clash';

const HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]; // 9 AM .. 9 PM

function formatHour(h: number): string {
  if (h === 12) return '12:00 PM';
  if (h > 12) return `${h - 12}:00 PM`;
  return `${h}:00 AM`;
}

function formatHourShort(h: number): string {
  if (h === 12) return '12 PM';
  if (h > 12) return `${h - 12} PM`;
  return `${h} AM`;
}

function formatDayDate(startIso: string, offsetDays: number): { short: string; weekday: string } {
  const [y, m, d] = startIso.split('-').map(Number);
  if (!y || !m || !d) return { short: '', weekday: '' };
  const date = new Date(y, m - 1, d + offsetDays);
  return {
    short: date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }),
    weekday: date.toLocaleDateString('en-GB', { weekday: 'short' }),
  };
}

function durationLabel(start: number, end: number): string {
  const diff = end - start;
  return diff === 1 ? '1 hr' : `${diff} hrs`;
}

function cleanTitle(title: string): string {
  return title.replace(/^(Clash|Setup):\s*/i, '');
}

function timePeriod(startHour: number): 'morning' | 'afternoon' | 'evening' {
  if (startHour < 12) return 'morning';
  if (startHour < 17) return 'afternoon';
  return 'evening';
}

const PERIOD_META = {
  morning: {
    label: 'Morning',
    range: '9:00 AM – 12:00 PM',
    icon: Sunrise,
    iconWrap: 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]',
  },
  afternoon: {
    label: 'Afternoon',
    range: '12:00 PM – 5:00 PM',
    icon: Sun,
    iconWrap: 'bg-[#EEF2FF] text-[#1F4FD8] border-[#C7D2FE]',
  },
  evening: {
    label: 'Evening',
    range: '5:00 PM – 9:00 PM',
    icon: Moon,
    iconWrap: 'bg-[#F3F4F6] text-[#374151] border-[#D1D5DB]',
  },
} as const;

export function SchedulePage() {
  const { activeFestId } = useAuth();
  const { state, syncVenues, syncScheduleSlots, showToast } = useFest();

  const [venues, setVenues] = useState<ApiVenue[]>([]);
  const [slots, setSlots] = useState<ApiScheduleSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [day, setDay] = useState<ScheduleDay>(1);
  const [viewMode, setViewMode] = useState<ViewMode>('agenda');
  const [venueFilter, setVenueFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [addOpen, setAddOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);

  const [newSlot, setNewSlot] = useState({
    venueId: '',
    title: '',
    kind: 'event' as 'event' | 'setup',
    startHour: 11,
    endHour: 13,
  });

  const [manualMove, setManualMove] = useState({
    venueId: '',
    startHour: 9,
    endHour: 10,
  });

  const loadData = useCallback(
    async (festId: string) => {
      setLoading(true);
      setLoadError(null);
      try {
        const [venuesRes, slotsRes] = await Promise.all([
          fetchVenuesApi(festId),
          fetchScheduleSlotsApi(festId),
        ]);
        setVenues(venuesRes.venues);
        setSlots(slotsRes.slots);
        syncVenues(venuesRes.venues);
        syncScheduleSlots(slotsRes.slots);
        if (venuesRes.venues.length > 0) {
          setNewSlot((prev) => ({
            ...prev,
            venueId:
              prev.venueId && venuesRes.venues.some((v) => v.id === prev.venueId)
                ? prev.venueId
                : venuesRes.venues[0].id,
          }));
        }
      } catch (err) {
        setLoadError(err instanceof ApiError ? err.message : 'Unable to load schedule.');
      } finally {
        setLoading(false);
      }
    },
    [syncScheduleSlots, syncVenues]
  );

  useEffect(() => {
    if (!activeFestId) {
      setLoading(false);
      return;
    }
    void loadData(activeFestId);
  }, [activeFestId, loadData]);

  const replaceDaySlots = (nextDay: ScheduleDay, daySlotsFromServer: ApiScheduleSlot[]) => {
    setSlots((prev) => {
      const merged = [...prev.filter((s) => s.day !== nextDay), ...daySlotsFromServer];
      syncScheduleSlots(merged);
      return merged;
    });
  };

  const venueMap = useMemo(() => {
    const map = new Map<string, ApiVenue>();
    for (const v of venues) map.set(v.id, v);
    return map;
  }, [venues]);

  const dayCards = useMemo(
    () =>
      ([1, 2, 3] as ScheduleDay[]).map((d) => {
        const dSlots = slots.filter((s) => s.day === d);
        const events = dSlots.filter((s) => s.kind === 'event').length;
        const setups = dSlots.filter((s) => s.kind === 'setup').length;
        const clashCount = dSlots.filter((s) => s.clash).length;
        const date = formatDayDate(state.festDetails.startDate, d - 1);
        return {
          id: d,
          title: `Day ${d}`,
          dateLabel: date.short ? `${date.weekday}, ${date.short}` : `Day ${d}`,
          count: dSlots.length,
          events,
          setups,
          clashCount,
        };
      }),
    [slots, state.festDetails.startDate]
  );

  const daySlots = useMemo(
    () =>
      slots
        .filter((s) => s.day === day)
        .sort(
          (a, b) =>
            a.startHour - b.startHour || a.endHour - b.endHour || a.title.localeCompare(b.title)
        ),
    [slots, day]
  );

  const clashes = useMemo(() => daySlots.filter((s) => s.clash), [daySlots]);
  const setupCount = daySlots.filter((s) => s.kind === 'setup').length;
  const eventCount = daySlots.filter((s) => s.kind === 'event').length;
  const activeVenueCount = new Set(daySlots.map((s) => s.venueId)).size;

  const hourlyLoad = useMemo(() => {
    const data = HOURS.slice(0, -1).map((h) => {
      const active = daySlots.filter((s) => h >= s.startHour && h < s.endHour);
      const hasClash = active.some((s) => s.clash);
      return { hour: h, count: active.length, hasClash };
    });
    const maxCount = Math.max(1, ...data.map((d) => d.count));
    const peak = data.reduce((best, cur) => (cur.count > best.count ? cur : best), data[0]);
    return { data, maxCount, peak };
  }, [daySlots]);

  const modalSlot = useMemo(
    () => daySlots.find((s) => s.id === editingSlotId) ?? null,
    [daySlots, editingSlotId]
  );

  const openSlotModal = (slot: ApiScheduleSlot) => {
    setEditingSlotId(slot.id);
    setManualMove({
      venueId: slot.venueId,
      startHour: slot.startHour,
      endHour: slot.endHour,
    });
  };

  const hasFilters = venueFilter !== 'all' || typeFilter !== 'all' || searchQuery.trim().length > 0;

  const filteredSlots = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return daySlots.filter((s) => {
      if (venueFilter !== 'all' && s.venueId !== venueFilter) return false;
      if (typeFilter === 'event' && s.kind !== 'event') return false;
      if (typeFilter === 'setup' && s.kind !== 'setup') return false;
      if (typeFilter === 'clash' && !s.clash) return false;
      if (q) {
        const venueName = venueMap.get(s.venueId)?.name.toLowerCase() ?? '';
        if (!s.title.toLowerCase().includes(q) && !venueName.includes(q)) return false;
      }
      return true;
    });
  }, [daySlots, venueFilter, typeFilter, searchQuery, venueMap]);

  const groupedSlots = useMemo(() => {
    const groups: Record<'morning' | 'afternoon' | 'evening', ApiScheduleSlot[]> = {
      morning: [],
      afternoon: [],
      evening: [],
    };
    for (const s of filteredSlots) {
      groups[timePeriod(s.startHour)].push(s);
    }
    return groups;
  }, [filteredSlots]);

  const quickSuggestions = useMemo(() => {
    if (!modalSlot) return [];
    const duration = modalSlot.endHour - modalSlot.startHour;
    const suggestions: Array<{
      id: string;
      label: string;
      detail: string;
      badge: string;
      tone: 'green' | 'amber';
      venueId: string;
      startHour: number;
      endHour: number;
    }> = [];

    const isFree = (venueId: string, start: number, end: number) =>
      !daySlots.some(
        (s) =>
          s.id !== modalSlot.id &&
          s.venueId === venueId &&
          start < s.endHour &&
          end > s.startHour
      );

    for (const v of venues) {
      if (v.id === modalSlot.venueId) continue;
      if (isFree(v.id, modalSlot.startHour, modalSlot.endHour)) {
        suggestions.push({
          id: `alt-venue-${v.id}`,
          label: `${v.name} · ${formatHour(modalSlot.startHour)} – ${formatHour(
            modalSlot.endHour
          )}`,
          detail: `${v.name} is completely open during this time.`,
          badge: 'Open venue',
          tone: 'green',
          venueId: v.id,
          startHour: modalSlot.startHour,
          endHour: modalSlot.endHour,
        });
        break;
      }
    }

    for (let h = 9; h + duration <= 21; h += 1) {
      if (h === modalSlot.startHour) continue;
      if (isFree(modalSlot.venueId, h, h + duration)) {
        const currentVenueName = venueMap.get(modalSlot.venueId)?.name || 'venue';
        suggestions.push({
          id: `alt-time-${h}`,
          label: `${currentVenueName} · ${formatHour(h)} – ${formatHour(h + duration)}`,
          detail: `Uses an open ${duration}-hour window on Day ${day}.`,
          badge: 'Same venue',
          tone: 'amber',
          venueId: modalSlot.venueId,
          startHour: h,
          endHour: h + duration,
        });
        break;
      }
    }

    return suggestions;
  }, [day, daySlots, modalSlot, venues, venueMap]);

  const newSlotOverlap = useMemo(
    () =>
      daySlots.find(
        (s) =>
          s.venueId === newSlot.venueId &&
          newSlot.startHour < s.endHour &&
          newSlot.endHour > s.startHour
      ) ?? null,
    [daySlots, newSlot.venueId, newSlot.startHour, newSlot.endHour]
  );

  const visibleVenues =
    venueFilter === 'all' ? venues : venues.filter((v) => v.id === venueFilter);

  const handleStartHourChange = (nextStart: number) => {
    setNewSlot((prev) => ({
      ...prev,
      startHour: nextStart,
      endHour: prev.endHour <= nextStart ? Math.min(21, nextStart + 1) : prev.endHour,
    }));
  };

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !activeFestId ||
      !newSlot.title.trim() ||
      !newSlot.venueId ||
      newSlot.endHour <= newSlot.startHour
    ) {
      return;
    }
    setSubmitting(true);
    try {
      const trimmed = newSlot.title.trim();
      const formattedTitle =
        newSlot.kind === 'setup' && !trimmed.toLowerCase().startsWith('setup')
          ? `Setup: ${trimmed}`
          : trimmed;

      const res = await createScheduleSlotApi(activeFestId, {
        venueId: newSlot.venueId,
        day,
        title: formattedTitle,
        kind: newSlot.kind,
        startHour: newSlot.startHour,
        endHour: newSlot.endHour,
      });

      replaceDaySlots(day, res.allDaySlots);
      setNewSlot({
        venueId: venues[0]?.id ?? '',
        title: '',
        kind: 'event',
        startHour: 11,
        endHour: 13,
      });
      setAddOpen(false);
      if (res.slot.clash) {
        showToast('Schedule slot added — clash flagged on timeline.', 'amber');
      } else {
        showToast('Schedule slot added.', 'green');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not add schedule slot.', 'red');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResolveSlot = async (
    slotId: string,
    resolution: { venueId: string; startHour: number; endHour: number }
  ) => {
    if (!activeFestId || submitting) return;
    if (resolution.endHour <= resolution.startHour) {
      showToast('End hour must be after start hour.', 'red');
      return;
    }
    setSubmitting(true);
    try {
      const res = await resolveScheduleSlotApi(activeFestId, slotId, {
        venueId: resolution.venueId,
        day,
        startHour: resolution.startHour,
        endHour: resolution.endHour,
      });
      replaceDaySlots(day, res.allDaySlots);
      setEditingSlotId(null);
      if (res.slot.clash) {
        showToast('Slot moved, but it still overlaps another booking.', 'amber');
      } else {
        showToast('Schedule updated and all slots rechecked.', 'green');
      }
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update schedule slot.', 'red');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    if (!activeFestId || submitting) return;
    setSubmitting(true);
    try {
      const res = await deleteScheduleSlotApi(activeFestId, slotId);
      replaceDaySlots(day, res.slots);
      setEditingSlotId(null);
      showToast('Slot deleted and clashes rechecked.', 'neutral');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not delete slot.', 'red');
    } finally {
      setSubmitting(false);
    }
  };

  const clearFilters = () => {
    setVenueFilter('all');
    setTypeFilter('all');
    setSearchQuery('');
  };

  return (
    <AppShell
      title="Schedule"
      headerRight={
        <>
          <span className="hidden text-[13px] text-[#6B7280] tabular-nums sm:inline">
            {APP_TODAY_LABEL}
          </span>
          <button
            type="button"
            disabled={!activeFestId || venues.length === 0}
            onClick={() => setAddOpen(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white shadow-xs transition-colors hover:bg-[#1A42B8] disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            Add slot
          </button>
        </>
      }
    >
      {!activeFestId ? (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <h2 className="text-[15px] font-semibold text-[#111827]">No active fest</h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Complete Step 1 (Fest details) before creating a schedule.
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
          Loading schedule…
        </div>
      ) : loadError ? (
        <div className="rounded-[6px] border border-[#FECACA] bg-white p-6">
          <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData(activeFestId)}
            className="mt-4 h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Retry
          </button>
        </div>
      ) : venues.length === 0 ? (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <h2 className="text-[15px] font-semibold text-[#111827]">No venues mapped yet</h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Add campus venues in Step 2 (Campus blueprint) to build your event timeline.
          </p>
          <Link
            to="/setup/blueprint"
            className="mt-4 inline-flex h-9 items-center rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Open Campus blueprint
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Elegant Day Selector Cards */}
          <section className="grid grid-cols-1 gap-3 md:grid-cols-3" aria-label="Select fest day">
            {dayCards.map((card) => {
              const active = day === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setDay(card.id)}
                  aria-pressed={active}
                  className={`group relative overflow-hidden rounded-[8px] border p-4 text-left transition-all ${
                    active
                      ? 'border-[#1F4FD8] bg-white shadow-sm ring-1 ring-[#1F4FD8]/20'
                      : 'border-[#E5E7EB] bg-white hover:border-[#C7D2FE] hover:bg-[#F9FAFB]'
                  }`}
                >
                  <span
                    className={`absolute inset-x-0 top-0 h-[3px] transition-colors ${
                      active ? 'bg-[#1F4FD8]' : 'bg-transparent group-hover:bg-[#DBEAFE]'
                    }`}
                    aria-hidden="true"
                  />

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div
                        className={`text-[12px] font-semibold uppercase tracking-wide ${
                          active ? 'text-[#1F4FD8]' : 'text-[#6B7280]'
                        }`}
                      >
                        {card.title}
                      </div>
                      <div className="mt-0.5 text-[18px] font-semibold leading-6 text-[#111827] tabular-nums">
                        {card.dateLabel}
                      </div>
                    </div>

                    {card.clashCount > 0 ? (
                      <StatusBadge label={`${card.clashCount} clash`} tone="red" />
                    ) : (
                      <StatusBadge label="Clear" tone="green" />
                    )}
                  </div>

                  <div className="mt-3 flex items-center gap-3 text-[12px] text-[#4B5563] tabular-nums">
                    <span className="inline-flex items-center gap-1">
                      <Sparkles className="h-3.5 w-3.5 text-[#1F4FD8]" />
                      {card.events} events
                    </span>
                    <span className="text-[#D1D5DB]">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Wrench className="h-3.5 w-3.5 text-[#6B7280]" />
                      {card.setups} setups
                    </span>
                  </div>
                </button>
              );
            })}
          </section>

          {/* Day Snapshot + Hourly Rush Mini-Chart */}
          <section className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:col-span-7">
              <div className="rounded-[8px] border border-[#E5E7EB] bg-white p-3.5">
                <div className="flex items-center gap-2 text-[12px] font-medium text-[#6B7280]">
                  <span className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-[#EEF2FF] text-[#1F4FD8]">
                    <Sparkles className="h-3.5 w-3.5" />
                  </span>
                  Events
                </div>
                <div className="mt-2 text-[22px] font-semibold leading-7 text-[#111827] tabular-nums">
                  {eventCount}
                </div>
              </div>

              <div className="rounded-[8px] border border-[#E5E7EB] bg-white p-3.5">
                <div className="flex items-center gap-2 text-[12px] font-medium text-[#6B7280]">
                  <span className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-[#F3F4F6] text-[#4B5563]">
                    <Wrench className="h-3.5 w-3.5" />
                  </span>
                  Setups
                </div>
                <div className="mt-2 text-[22px] font-semibold leading-7 text-[#111827] tabular-nums">
                  {setupCount}
                </div>
              </div>

              <div className="rounded-[8px] border border-[#E5E7EB] bg-white p-3.5">
                <div className="flex items-center gap-2 text-[12px] font-medium text-[#6B7280]">
                  <span className="flex h-6 w-6 items-center justify-center rounded-[5px] bg-[#F0FDF4] text-[#16A34A]">
                    <MapPin className="h-3.5 w-3.5" />
                  </span>
                  Venues
                </div>
                <div className="mt-2 text-[22px] font-semibold leading-7 text-[#111827] tabular-nums">
                  {activeVenueCount}
                  <span className="ml-1 text-[13px] font-normal text-[#6B7280]">
                    / {venues.length}
                  </span>
                </div>
              </div>

              <div
                className={`rounded-[8px] border p-3.5 ${
                  clashes.length > 0
                    ? 'border-[#FECACA] bg-[#FEF2F2]/70'
                    : 'border-[#BBF7D0] bg-[#F0FDF4]/70'
                }`}
              >
                <div
                  className={`flex items-center gap-2 text-[12px] font-medium ${
                    clashes.length > 0 ? 'text-[#B91C1C]' : 'text-[#166534]'
                  }`}
                >
                  {clashes.length > 0 ? (
                    <AlertCircle className="h-4 w-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  )}
                  Status
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span
                    className={`text-[18px] font-semibold leading-7 tabular-nums ${
                      clashes.length > 0 ? 'text-[#B91C1C]' : 'text-[#166534]'
                    }`}
                  >
                    {clashes.length > 0 ? `${clashes.length} clash` : 'Clear'}
                  </span>
                  {clashes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => openSlotModal(clashes[0])}
                      className="rounded-[5px] bg-[#DC2626] px-2 py-1 text-[11px] font-semibold text-white hover:bg-[#B91C1C]"
                    >
                      Fix
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Sleek Day Activity Chart (9 AM – 9 PM) */}
            <div className="flex flex-col justify-between rounded-[8px] border border-[#E5E7EB] bg-white px-4 py-3 xl:col-span-5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-[13px] font-semibold text-[#111827]">
                    Busy hours · Day {day}
                  </h2>
                  <p className="text-[11px] text-[#6B7280] tabular-nums">
                    {hourlyLoad.peak.count > 0
                      ? `Peak at ${formatHourShort(hourlyLoad.peak.hour)} (${hourlyLoad.peak.count} active)`
                      : 'No activity scheduled'}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-[11px] text-[#6B7280]">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-[2px] bg-[#1F4FD8]" />
                    Active
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-[2px] bg-[#DC2626]" />
                    Clash
                  </span>
                </div>
              </div>

              <div className="mt-2.5 flex h-[48px] items-end gap-1.5">
                {hourlyLoad.data.map((bar) => {
                  const heightPct =
                    bar.count === 0 ? 10 : Math.max(22, (bar.count / hourlyLoad.maxCount) * 100);
                  return (
                    <div
                      key={bar.hour}
                      className="flex flex-1 flex-col items-center gap-1"
                      title={`${formatHourShort(bar.hour)}: ${bar.count} active${bar.hasClash ? ' (clash)' : ''}`}
                    >
                      <div className="flex h-[34px] w-full items-end">
                        <div
                          className={`w-full rounded-t-[3px] transition-all ${
                            bar.count === 0
                              ? 'bg-[#E5E7EB]'
                              : bar.hasClash
                                ? 'bg-[#DC2626]'
                                : 'bg-[#1F4FD8]/85 hover:bg-[#1F4FD8]'
                          }`}
                          style={{ height: `${heightPct}%` }}
                        />
                      </div>
                      <span className="text-[10px] leading-none text-[#6B7280] tabular-nums">
                        {bar.hour % 3 === 0
                          ? bar.hour === 12
                            ? '12'
                            : bar.hour > 12
                              ? bar.hour - 12
                              : bar.hour
                          : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Clash Callout */}
          {clashes.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#FECACA] border-l-4 border-l-[#DC2626] bg-[#FEF2F2] px-4 py-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" strokeWidth={2} />
                <div className="text-[13px]">
                  <span className="font-semibold text-[#991B1B]">
                    {clashes.length} scheduling {clashes.length === 1 ? 'overlap' : 'overlaps'} on
                    Day {day}:
                  </span>{' '}
                  <span className="text-[#7F1D1D]">
                    {venueMap.get(clashes[0].venueId)?.name} ({formatHour(clashes[0].startHour)} –{' '}
                    {formatHour(clashes[0].endHour)})
                  </span>
                  {clashes[0].clashReason && (
                    <p className="mt-0.5 text-[12px] text-[#7F1D1D]/90">{clashes[0].clashReason}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => openSlotModal(clashes[0])}
                className="h-8 shrink-0 rounded-[6px] bg-[#DC2626] px-3.5 text-[12px] font-semibold text-white hover:bg-[#B91C1C]"
              >
                Fix clash now
              </button>
            </div>
          )}

          {/* Filter & View Switch Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#E5E7EB] bg-white px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#9CA3AF]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search event or venue..."
                  aria-label="Search schedule"
                  className="h-8 w-[200px] rounded-[6px] border border-[#D1D5DB] bg-[#F9FAFB] pl-8 pr-2.5 text-[13px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#1F4FD8] focus:bg-white focus:outline-none"
                />
              </div>

              <select
                value={venueFilter}
                onChange={(e) => setVenueFilter(e.target.value)}
                aria-label="Filter by venue"
                className="h-8 rounded-[6px] border border-[#D1D5DB] bg-white pl-3 text-[13px] text-[#111827]"
              >
                <option value="all">All venues</option>
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>

              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}
                aria-label="Filter by type"
                className="h-8 rounded-[6px] border border-[#D1D5DB] bg-white pl-3 text-[13px] text-[#111827]"
              >
                <option value="all">All types</option>
                <option value="event">Events only</option>
                <option value="setup">Setups only</option>
                <option value="clash">Clashes only ({clashes.length})</option>
              </select>

              {hasFilters && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex h-8 items-center gap-1 rounded-[6px] px-2 text-[12px] font-medium text-[#4B5563] hover:bg-[#F3F4F6] hover:text-[#111827]"
                >
                  <X className="h-3.5 w-3.5" />
                  Clear
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden text-[12px] text-[#6B7280] tabular-nums sm:inline">
                {filteredSlots.length} of {daySlots.length}
              </span>
              <div
                className="inline-flex rounded-[6px] border border-[#D1D5DB] bg-[#F3F4F6] p-0.5 text-[12px]"
                role="tablist"
                aria-label="Schedule view"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'agenda'}
                  onClick={() => setViewMode('agenda')}
                  className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 font-medium transition-colors ${
                    viewMode === 'agenda'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  <LayoutList className="h-3.5 w-3.5" />
                  List
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={viewMode === 'timeline'}
                  onClick={() => setViewMode('timeline')}
                  className={`inline-flex items-center gap-1.5 rounded-[5px] px-2.5 py-1 font-medium transition-colors ${
                    viewMode === 'timeline'
                      ? 'bg-white text-[#111827] shadow-xs'
                      : 'text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Timeline
                </button>
              </div>
            </div>
          </div>

          {/* DEFAULT: Visual Vertical-Rail Agenda View */}
          {viewMode === 'agenda' ? (
            filteredSlots.length === 0 ? (
              <div className="rounded-[8px] border border-[#E5E7EB] bg-white px-4 py-12 text-center">
                <p className="text-[14px] font-medium text-[#111827]">
                  {daySlots.length === 0
                    ? `No slots scheduled on Day ${day} yet.`
                    : 'No schedule items match your filter.'}
                </p>
                {hasFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-2 text-[13px] font-medium text-[#1F4FD8] hover:underline"
                  >
                    Show all Day {day} items
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddOpen(true)}
                    className="mt-2 text-[13px] font-medium text-[#1F4FD8] hover:underline"
                  >
                    Add first slot
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-5">
                {(['morning', 'afternoon', 'evening'] as const).map((period) => {
                  const pSlots = groupedSlots[period];
                  if (pSlots.length === 0) return null;
                  const meta = PERIOD_META[period];
                  const PeriodIcon = meta.icon;
                  return (
                    <section key={period} className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`flex h-8 w-8 items-center justify-center rounded-[7px] border ${meta.iconWrap}`}
                          >
                            <PeriodIcon className="h-4 w-4" />
                          </span>
                          <div>
                            <h2 className="text-[15px] font-semibold leading-5 text-[#111827]">
                              {meta.label}
                            </h2>
                            <p className="text-[12px] text-[#6B7280] tabular-nums">{meta.range}</p>
                          </div>
                        </div>
                        <span className="rounded-full border border-[#E5E7EB] bg-white px-2.5 py-0.5 text-[12px] font-medium text-[#4B5563] tabular-nums">
                          {pSlots.length} {pSlots.length === 1 ? 'slot' : 'slots'}
                        </span>
                      </div>

                      <ul className="space-y-2.5">
                        {pSlots.map((slot, idx) => {
                          const venue = venueMap.get(slot.venueId);
                          const isLast = idx === pSlots.length - 1;
                          const dotColor = slot.clash
                            ? 'bg-[#DC2626] ring-4 ring-[#FEE2E2]'
                            : slot.kind === 'setup'
                              ? 'border-2 border-[#6B7280] bg-white'
                              : 'bg-[#1F4FD8] ring-4 ring-[#EEF2FF]';
                          const cardStyle = slot.clash
                            ? 'border-[#FECACA] border-l-[3px] border-l-[#DC2626] bg-[#FEF2F2]/60 hover:bg-[#FEF2F2]'
                            : slot.kind === 'setup'
                              ? 'border-dashed border-[#D1D5DB] bg-[#F9FAFB] hover:border-[#9CA3AF] hover:bg-white'
                              : 'border-[#E5E7EB] border-l-[3px] border-l-[#1F4FD8] bg-white hover:border-[#C7D2FE] hover:shadow-xs';

                          return (
                            <li
                              key={slot.id}
                              className="grid grid-cols-1 gap-2 sm:grid-cols-[132px_28px_1fr] sm:items-stretch sm:gap-0"
                            >
                              <div className="flex items-baseline gap-2 sm:flex-col sm:items-end sm:justify-center sm:pr-3 sm:text-right">
                                <span className="text-[13px] font-semibold text-[#111827] tabular-nums">
                                  {formatHour(slot.startHour)}
                                </span>
                                <span className="text-[11px] text-[#6B7280] tabular-nums">
                                  to {formatHourShort(slot.endHour)} ·{' '}
                                  {durationLabel(slot.startHour, slot.endHour)}
                                </span>
                              </div>

                              <div
                                className="relative hidden flex-col items-center sm:flex"
                                aria-hidden="true"
                              >
                                <span
                                  className="h-1/2 w-px bg-[#E5E7EB]"
                                  style={{ visibility: idx === 0 ? 'hidden' : 'visible' }}
                                />
                                <span
                                  className={`relative z-10 h-2.5 w-2.5 shrink-0 rounded-full ${dotColor}`}
                                />
                                <span
                                  className="h-1/2 w-px bg-[#E5E7EB]"
                                  style={{ visibility: isLast ? 'hidden' : 'visible' }}
                                />
                              </div>

                              <div
                                className={`flex flex-col gap-2.5 rounded-[8px] border px-4 py-3 transition-all sm:flex-row sm:items-center sm:justify-between ${cardStyle}`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => openSlotModal(slot)}
                                      className="text-left text-[14px] font-semibold leading-5 text-[#111827] hover:text-[#1F4FD8] hover:underline"
                                    >
                                      {cleanTitle(slot.title)}
                                    </button>
                                    <StatusBadge
                                      label={
                                        slot.clash
                                          ? 'Clash'
                                          : slot.kind === 'setup'
                                            ? 'Setup'
                                            : 'Event'
                                      }
                                      tone={
                                        slot.clash
                                          ? 'red'
                                          : slot.kind === 'setup'
                                            ? 'neutral'
                                            : 'green'
                                      }
                                    />
                                  </div>

                                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-[#4B5563]">
                                    <span className="inline-flex items-center gap-1.5">
                                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#6B7280]" />
                                      <span className="font-medium text-[#374151]">
                                        {venue?.name ?? slot.venueId}
                                      </span>
                                      {venue && (
                                        <span className="text-[#9CA3AF]">({venue.type})</span>
                                      )}
                                    </span>
                                    {venue && (
                                      <span className="inline-flex items-center gap-1 text-[#6B7280] tabular-nums">
                                        <Users className="h-3.5 w-3.5 shrink-0 text-[#9CA3AF]" />
                                        {formatINRPlain(venue.capacity)} cap
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex shrink-0 items-center gap-2">
                                  {slot.clash ? (
                                    <button
                                      type="button"
                                      onClick={() => openSlotModal(slot)}
                                      className="h-8 rounded-[6px] bg-[#DC2626] px-3 text-[12px] font-semibold text-white hover:bg-[#B91C1C]"
                                    >
                                      Fix clash
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => openSlotModal(slot)}
                                      className="h-8 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[12px] font-medium text-[#374151] hover:border-[#1F4FD8] hover:text-[#1F4FD8]"
                                    >
                                      Edit / move
                                    </button>
                                  )}
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  );
                })}
              </div>
            )
          ) : (
            /* OPTIONAL: Polished 12-Hour Timeline Grid */
            <section className="overflow-hidden rounded-[8px] border border-[#E5E7EB] bg-white">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2 text-[12px] text-[#4B5563]">
                <span>Click any block to move, delete, or resolve overlaps.</span>
                <div className="flex items-center gap-4">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-[2px] border border-[#C7D2FE] border-l-2 border-l-[#1F4FD8] bg-[#EEF2FF]" />
                    Event
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-[2px] border border-dashed border-[#9CA3AF] bg-[#F3F4F6]" />
                    Setup
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-3 w-3 rounded-[2px] border border-[#DC2626] bg-[#FEF2F2]" />
                    Clash
                  </span>
                </div>
              </div>

              <div className="overflow-x-auto">
                <div className="min-w-[1040px]">
                  <div className="grid grid-cols-[180px_1fr] border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                    <div className="flex items-center border-r border-[#E5E7EB] px-4 py-2.5">
                      Venue
                    </div>
                    <div className="grid grid-cols-12">
                      {HOURS.slice(0, -1).map((h) => (
                        <div
                          key={h}
                          className="border-r border-[#E5E7EB] py-2.5 text-center last:border-r-0 tabular-nums"
                        >
                          {formatHourShort(h)}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="divide-y divide-[#E5E7EB]">
                    {visibleVenues.map((venue) => {
                      const rowSlots = filteredSlots.filter((s) => s.venueId === venue.id);
                      const hasClash = rowSlots.some((s) => s.clash);
                      const normalSlots = rowSlots.filter((s) => !s.clash);
                      const clashSlots = rowSlots.filter((s) => s.clash);
                      const statusDot =
                        venue.status === 'Ready'
                          ? 'bg-[#16A34A]'
                          : venue.status === 'Setup'
                            ? 'bg-[#D97706]'
                            : 'bg-[#DC2626]';

                      return (
                        <div key={venue.id} className="grid grid-cols-[180px_1fr]">
                          <div className="flex flex-col justify-center border-r border-[#E5E7EB] px-4 py-3">
                            <div className="flex items-center gap-2">
                              <span
                                className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`}
                                title={`Status: ${venue.status}`}
                              />
                              <span className="truncate text-[13px] font-semibold text-[#111827]">
                                {venue.name}
                              </span>
                            </div>
                            <span className="mt-0.5 pl-4 text-[11px] text-[#6B7280] tabular-nums">
                              {venue.type} · {formatINRPlain(venue.capacity)} cap
                            </span>
                          </div>

                          <div className="relative py-2.5">
                            <div className="pointer-events-none absolute inset-0 grid grid-cols-12">
                              {HOURS.slice(0, -1).map((h) => (
                                <div
                                  key={h}
                                  className="border-r border-[#F3F4F6] last:border-r-0"
                                />
                              ))}
                            </div>

                            <div className="relative z-10 grid min-h-[48px] grid-cols-12 items-center gap-y-1 px-0.5">
                              {normalSlots.map((slot) => {
                                const startCol = Math.max(1, slot.startHour - 8);
                                const endCol = Math.min(13, slot.endHour - 8);
                                const span = endCol - startCol;
                                return (
                                  <button
                                    key={slot.id}
                                    type="button"
                                    onClick={() => openSlotModal(slot)}
                                    style={{ gridColumn: `${startCol} / ${endCol}` }}
                                    className={`mx-0.5 flex min-h-[44px] flex-col justify-center rounded-[6px] px-2.5 py-1.5 text-left transition-all ${
                                      slot.kind === 'setup'
                                        ? 'border border-dashed border-[#9CA3AF] bg-[#F3F4F6] text-[#374151] hover:bg-[#E5E7EB]'
                                        : 'border border-[#C7D2FE] border-l-[3px] border-l-[#1F4FD8] bg-[#EEF2FF] text-[#111827] hover:bg-[#E0E7FF] hover:shadow-xs'
                                    }`}
                                    title={`${cleanTitle(slot.title)} (${formatHour(slot.startHour)} – ${formatHour(slot.endHour)})`}
                                  >
                                    <span className="truncate text-[12px] font-semibold leading-tight">
                                      {cleanTitle(slot.title)}
                                    </span>
                                    {span >= 2 && (
                                      <span className="mt-0.5 truncate text-[10px] text-[#4B5563] tabular-nums">
                                        {formatHourShort(slot.startHour)} –{' '}
                                        {formatHourShort(slot.endHour)}
                                      </span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>

                            {hasClash && (
                              <div className="relative z-10 mt-1.5 grid grid-cols-12 items-center px-0.5">
                                {clashSlots.map((slot) => {
                                  const startCol = Math.max(1, slot.startHour - 8);
                                  const endCol = Math.min(13, slot.endHour - 8);
                                  return (
                                    <button
                                      key={slot.id}
                                      type="button"
                                      onClick={() => openSlotModal(slot)}
                                      style={{ gridColumn: `${startCol} / ${endCol}` }}
                                      className="mx-0.5 flex min-h-[42px] items-center rounded-[6px] border-[1.5px] border-[#DC2626] bg-[#FEF2F2] px-2.5 py-1 text-left text-[12px] font-semibold leading-tight text-[#B91C1C] hover:bg-[#FEE2E2]"
                                      title="Click to fix clash"
                                    >
                                      <span className="truncate">{cleanTitle(slot.title)}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {/* Add Slot Modal */}
      <Modal
        open={addOpen}
        title={`Add slot to Day ${day}`}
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
              form="add-slot-form"
              disabled={submitting}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              {submitting ? 'Saving…' : 'Add slot'}
            </button>
          </>
        }
      >
        <form id="add-slot-form" onSubmit={(e) => void handleAddSlot(e)} className="space-y-3">
          <div>
            <label htmlFor="slot-title" className="block text-[13px] font-medium text-[#111827]">
              Event or setup name
            </label>
            <input
              id="slot-title"
              autoFocus
              required
              placeholder="e.g. Photography walk briefing"
              value={newSlot.title}
              onChange={(e) => setNewSlot({ ...newSlot, title: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] focus:border-[#1F4FD8] focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="slot-venue" className="block text-[13px] font-medium text-[#111827]">
                Venue
              </label>
              <select
                id="slot-venue"
                value={newSlot.venueId}
                onChange={(e) => setNewSlot({ ...newSlot, venueId: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                {venues.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="slot-kind" className="block text-[13px] font-medium text-[#111827]">
                Type
              </label>
              <select
                id="slot-kind"
                value={newSlot.kind}
                onChange={(e) =>
                  setNewSlot({ ...newSlot, kind: e.target.value as 'event' | 'setup' })
                }
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                <option value="event">Event</option>
                <option value="setup">Setup block</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="slot-start" className="block text-[13px] font-medium text-[#111827]">
                Start time
              </label>
              <select
                id="slot-start"
                value={newSlot.startHour}
                onChange={(e) => handleStartHourChange(Number(e.target.value))}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                {HOURS.slice(0, -1).map((h) => (
                  <option key={h} value={h}>
                    {formatHour(h)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="slot-end" className="block text-[13px] font-medium text-[#111827]">
                End time
              </label>
              <select
                id="slot-end"
                value={newSlot.endHour}
                onChange={(e) => setNewSlot({ ...newSlot, endHour: Number(e.target.value) })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
              >
                {HOURS.filter((h) => h > newSlot.startHour).map((h) => (
                  <option key={h} value={h}>
                    {formatHour(h)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {newSlotOverlap && (
            <div className="flex items-start gap-2 rounded-[6px] border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[12px] text-[#92400E]">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Heads up: this overlaps with{' '}
                <strong>{cleanTitle(newSlotOverlap.title)}</strong> (
                {formatHour(newSlotOverlap.startHour)} – {formatHour(newSlotOverlap.endHour)}). You
                can still add it, and it will be flagged as a clash.
              </span>
            </div>
          )}
        </form>
      </Modal>

      {/* Resolve Clash / Edit Slot Modal */}
      <Modal
        open={Boolean(modalSlot)}
        title={
          modalSlot?.clash
            ? 'Fix schedule clash'
            : modalSlot
              ? cleanTitle(modalSlot.title)
              : 'Manage slot'
        }
        subtitle={
          modalSlot?.clashReason ||
          (modalSlot
            ? `${venueMap.get(modalSlot.venueId)?.name ?? ''} · Day ${modalSlot.day} · ${formatHour(
                modalSlot.startHour
              )} – ${formatHour(modalSlot.endHour)}`
            : undefined)
        }
        onClose={() => setEditingSlotId(null)}
      >
        {modalSlot && (
          <div className="space-y-4">
            {quickSuggestions.length > 0 && (
              <div className="space-y-2">
                <div className="text-[12px] font-medium text-[#6B7280]">Quick open options</div>
                {quickSuggestions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      void handleResolveSlot(modalSlot.id, {
                        venueId: opt.venueId,
                        startHour: opt.startHour,
                        endHour: opt.endHour,
                      })
                    }
                    className="flex w-full items-center justify-between gap-2 rounded-[6px] border border-[#D1D5DB] bg-white px-4 py-3 text-left hover:border-[#1F4FD8] hover:bg-[#EEF2FF]/60 disabled:opacity-60"
                  >
                    <div>
                      <div className="text-[13px] font-semibold text-[#111827]">{opt.label}</div>
                      <div className="mt-0.5 text-[12px] text-[#6B7280]">{opt.detail}</div>
                    </div>
                    <StatusBadge label={opt.badge} tone={opt.tone} />
                  </button>
                ))}
              </div>
            )}

            <div className="space-y-3 border-t border-[#E5E7EB] pt-3">
              <div className="text-[12px] font-medium text-[#6B7280]">Move to custom slot</div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <select
                  aria-label="Target venue"
                  value={manualMove.venueId}
                  onChange={(e) => setManualMove({ ...manualMove, venueId: e.target.value })}
                  className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-2.5 text-[13px]"
                >
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="New start hour"
                  value={manualMove.startHour}
                  onChange={(e) => {
                    const start = Number(e.target.value);
                    setManualMove((prev) => ({
                      ...prev,
                      startHour: start,
                      endHour: prev.endHour <= start ? start + 1 : prev.endHour,
                    }));
                  }}
                  className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-2.5 text-[13px]"
                >
                  {HOURS.slice(0, -1).map((h) => (
                    <option key={h} value={h}>
                      {formatHour(h)}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="New end hour"
                  value={manualMove.endHour}
                  onChange={(e) =>
                    setManualMove({ ...manualMove, endHour: Number(e.target.value) })
                  }
                  className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-2.5 text-[13px]"
                >
                  {HOURS.filter((h) => h > manualMove.startHour).map((h) => (
                    <option key={h} value={h}>
                      {formatHour(h)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleDeleteSlot(modalSlot.id)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-[#FECACA] bg-white px-3 text-[13px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-60"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Delete slot
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleResolveSlot(modalSlot.id, manualMove)}
                  className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
                >
                  {submitting ? 'Updating…' : 'Move & recheck'}
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
