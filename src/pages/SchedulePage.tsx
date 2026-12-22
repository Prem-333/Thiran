import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Trash2 } from 'lucide-react';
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

const HOURS = [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]; // 13 columns: 9 AM .. 9 PM

function formatHour(h: number): string {
  if (h === 12) return '12 PM';
  if (h > 12) return `${h - 12} PM`;
  return `${h} AM`;
}

export function SchedulePage() {
  const { activeFestId } = useAuth();
  const { syncVenues, syncScheduleSlots, showToast } = useFest();

  const [venues, setVenues] = useState<ApiVenue[]>([]);
  const [slots, setSlots] = useState<ApiScheduleSlot[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [day, setDay] = useState<ScheduleDay>(1);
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

  const daySlots = useMemo(() => slots.filter((s) => s.day === day), [slots, day]);
  const clashes = useMemo(() => daySlots.filter((s) => s.clash), [daySlots]);
  const activeClash = clashes[0] || null;
  const setupCount = daySlots.filter((s) => s.kind === 'setup').length;
  const eventCount = daySlots.filter((s) => s.kind === 'event').length;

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

    // 1) Try moving to another free venue at the exact same hour
    for (const v of venues) {
      if (v.id === modalSlot.venueId) continue;
      if (isFree(v.id, modalSlot.startHour, modalSlot.endHour)) {
        suggestions.push({
          id: `alt-venue-${v.id}`,
          label: `Move to ${v.name} (${formatHour(modalSlot.startHour)} – ${formatHour(
            modalSlot.endHour
          )})`,
          detail: `${v.name} is completely open during this window.`,
          badge: 'Open venue',
          tone: 'green',
          venueId: v.id,
          startHour: modalSlot.startHour,
          endHour: modalSlot.endHour,
        });
        break;
      }
    }

    // 2) Try finding a free time window at the same venue
    for (let h = 9; h + duration <= 21; h += 1) {
      if (h === modalSlot.startHour) continue;
      if (isFree(modalSlot.venueId, h, h + duration)) {
        const currentVenueName = venues.find((v) => v.id === modalSlot.venueId)?.name || 'venue';
        suggestions.push({
          id: `alt-time-${h}`,
          label: `Shift at ${currentVenueName} to ${formatHour(h)} – ${formatHour(h + duration)}`,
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
  }, [day, daySlots, modalSlot, venues]);

  const handleAddSlot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFestId || !newSlot.title.trim() || !newSlot.venueId || newSlot.endHour <= newSlot.startHour) {
      return;
    }
    setSubmitting(true);
    try {
      const formattedTitle =
        newSlot.kind === 'setup' && !newSlot.title.toLowerCase().startsWith('setup')
          ? `Setup: ${newSlot.title.trim()}`
          : newSlot.title.trim();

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

  return (
    <AppShell
      title="Schedule"
      headerRight={
        <>
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <button
            type="button"
            disabled={!activeFestId || venues.length === 0}
            onClick={() => setAddOpen(true)}
            className="h-9 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-50"
          >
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
        <div className="space-y-4">
          {/* Day Tabs + Legend */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB]">
            <div className="flex items-center gap-6">
              {([
                { id: 1 as ScheduleDay, label: 'Day 1 · 12 Mar' },
                { id: 2 as ScheduleDay, label: 'Day 2 · 13 Mar' },
                { id: 3 as ScheduleDay, label: 'Day 3 · 14 Mar' },
              ]).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setDay(t.id)}
                  className={`-mb-px border-b-2 pb-3 text-[14px] font-medium tabular-nums ${
                    day === t.id
                      ? 'border-[#1F4FD8] text-[#1F4FD8]'
                      : 'border-transparent text-[#4B5563] hover:text-[#111827]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-4 pb-2.5 text-[12px] text-[#4B5563]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3.5 w-3 rounded-[2px] border border-[#C7D2FE] border-l-2 border-l-[#1F4FD8] bg-[#EEF2FF]" />
                Event
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded-[2px] border border-dashed border-[#9CA3AF] bg-[#F3F4F6]" />
                Setup
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3.5 w-3.5 rounded-[2px] border border-[#DC2626] bg-[#FEF2F2]" />
                Clash
              </span>
            </div>
          </div>

          {/* Clash Banner */}
          {activeClash ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B91C1C]" strokeWidth={1.75} />
                <div className="text-[13px]">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge label="Clash" tone="red" />
                    <span className="font-semibold text-[#111827]">
                      {clashes.length} clash{clashes.length === 1 ? '' : 'es'} on Day {day} —{' '}
                      {venues.find((v) => v.id === activeClash.venueId)?.name} (
                      {formatHour(activeClash.startHour)} – {formatHour(activeClash.endHour)})
                    </span>
                  </div>
                  <p className="mt-1 text-[#4B5563]">{activeClash.clashReason}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openSlotModal(activeClash)}
                className="h-8 shrink-0 rounded-[6px] border border-[#FECACA] bg-white px-3 text-[12px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
              >
                Resolve clash
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 rounded-[6px] border border-[#BBF7D0] bg-[#F0FDF4] px-4 py-2.5 text-[13px] font-medium text-[#166534]">
              <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>No clashes on Day {day}. All venues maintain buffer spacing.</span>
            </div>
          )}

          {/* 13-Column Timeline Matrix */}
          <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
            <div className="overflow-x-auto">
              <div className="min-w-[980px]">
                {/* Header row */}
                <div className="grid grid-cols-[180px_1fr] border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                  <div className="flex items-center border-r border-[#E5E7EB] px-4 py-2.5">Venue</div>
                  <div className="grid grid-cols-13">
                    {HOURS.map((h) => (
                      <div
                        key={h}
                        className="border-r border-[#E5E7EB] py-2.5 text-center last:border-r-0 tabular-nums"
                      >
                        {formatHour(h)}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Venue rows */}
                <div className="divide-y divide-[#E5E7EB]">
                  {venues.map((venue) => {
                    const rowSlots = daySlots.filter((s) => s.venueId === venue.id);
                    const hasClash = rowSlots.some((s) => s.clash);
                    const normalSlots = rowSlots.filter((s) => !s.clash);
                    const clashSlots = rowSlots.filter((s) => s.clash);

                    return (
                      <div key={venue.id} className="grid grid-cols-[180px_1fr]">
                        <div className="flex flex-col justify-center border-r border-[#E5E7EB] px-4 py-3">
                          <span className="text-[13px] font-semibold text-[#111827]">
                            {venue.name}
                          </span>
                          <span className="mt-0.5 text-[11px] text-[#6B7280] tabular-nums">
                            {venue.type} · {formatINRPlain(venue.capacity)} cap
                          </span>
                        </div>

                        <div className="relative py-2.5">
                          {/* Vertical guide lines across 13 columns */}
                          <div className="pointer-events-none absolute inset-0 grid grid-cols-13">
                            {HOURS.map((h) => (
                              <div
                                key={h}
                                className="border-r border-[#F3F4F6] last:border-r-0"
                              />
                            ))}
                          </div>

                          {/* Top track: regular events and setup blocks */}
                          <div className="relative z-10 grid min-h-[44px] grid-cols-13 items-center gap-y-1 px-0.5">
                            {normalSlots.map((slot) => {
                              const startCol = Math.max(1, slot.startHour - 8);
                              const endCol = Math.min(14, slot.endHour - 8);
                              return (
                                <button
                                  key={slot.id}
                                  type="button"
                                  onClick={() => openSlotModal(slot)}
                                  style={{ gridColumn: `${startCol} / ${endCol}` }}
                                  className={`mx-0.5 flex min-h-[40px] items-center rounded-[5px] px-2 py-1 text-left text-[11px] font-medium leading-[1.2] transition-opacity hover:opacity-90 ${
                                    slot.kind === 'setup'
                                      ? 'border border-dashed border-[#9CA3AF] bg-[#F3F4F6] text-[#374151]'
                                      : 'border border-[#C7D2FE] border-l-[3px] border-l-[#1F4FD8] bg-[#EEF2FF] text-[#111827]'
                                  }`}
                                  title={`${slot.title} (${formatHour(slot.startHour)} – ${formatHour(
                                    slot.endHour
                                  )}) — Click to edit or remove`}
                                >
                                  <span className="break-words">{slot.title}</span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Sub-track for clashes so overlap is unmistakable */}
                          {hasClash && (
                            <div className="relative z-10 mt-1.5 grid grid-cols-13 items-center px-0.5">
                              {clashSlots.map((slot) => {
                                const startCol = Math.max(1, slot.startHour - 8);
                                const endCol = Math.min(14, slot.endHour - 8);
                                return (
                                  <button
                                    key={slot.id}
                                    type="button"
                                    onClick={() => openSlotModal(slot)}
                                    style={{ gridColumn: `${startCol} / ${endCol}` }}
                                    className="mx-0.5 flex min-h-[40px] items-center rounded-[5px] border-[1.5px] border-[#DC2626] bg-[#FEF2F2] px-1.5 py-1 text-left text-[11px] font-semibold leading-[1.15] text-[#B91C1C]"
                                    title="Click to resolve clash"
                                  >
                                    <span className="break-words">{slot.title}</span>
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

          {daySlots.length === 0 && (
            <div className="rounded-[6px] border border-dashed border-[#D1D5DB] bg-white px-4 py-6 text-center text-[13px] text-[#6B7280]">
              No slots scheduled on Day {day} yet. Click <strong>Add slot</strong> to schedule an event or setup block.
            </div>
          )}

          {/* Summary footer note */}
          <div className="rounded-[6px] border border-[#E5E7EB] bg-white px-4 py-3 text-[13px] text-[#4B5563] tabular-nums">
            Day {day} summary: {eventCount} events · {setupCount} setup blocks · {clashes.length}{' '}
            clash{clashes.length === 1 ? '' : 'es'} unresolved. Turnaround buffer default is 30
            minutes between events.
          </div>
        </div>
      )}

      {/* Add Slot Modal */}
      <Modal
        open={addOpen}
        title={`Add Day ${day} slot`}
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
              required
              placeholder="e.g. Photography walk briefing"
              value={newSlot.title}
              onChange={(e) => setNewSlot({ ...newSlot, title: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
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
                Start hour
              </label>
              <select
                id="slot-start"
                value={newSlot.startHour}
                onChange={(e) => {
                  const start = Number(e.target.value);
                  setNewSlot((prev) => ({
                    ...prev,
                    startHour: start,
                    endHour: prev.endHour <= start ? start + 1 : prev.endHour,
                  }));
                }}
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
                End hour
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
        </form>
      </Modal>

      {/* Resolve Clash / Edit Slot Modal */}
      <Modal
        open={Boolean(modalSlot)}
        title={modalSlot?.clash ? 'Resolve schedule clash' : modalSlot?.title || 'Manage slot'}
        subtitle={
          modalSlot?.clashReason ||
          (modalSlot
            ? `${venues.find((v) => v.id === modalSlot.venueId)?.name ?? ''} · ${formatHour(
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
