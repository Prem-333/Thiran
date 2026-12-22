import { useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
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
  const { state, addScheduleSlot, resolveScheduleClash } = useFest();

  const [day, setDay] = useState<ScheduleDay>(1);
  const [addOpen, setAddOpen] = useState(false);
  const [resolveOpen, setResolveOpen] = useState(false);

  const [newSlot, setNewSlot] = useState({
    venueId: 'seminar-a',
    title: '',
    kind: 'event' as 'event' | 'setup',
    startHour: 11,
    endHour: 13,
  });

  const daySlots = state.scheduleSlots.filter((s) => s.day === day);
  const clashes = daySlots.filter((s) => s.clash);
  const activeClash = clashes[0] || null;
  const setupCount = daySlots.filter((s) => s.kind === 'setup').length;
  const eventCount = daySlots.filter((s) => s.kind === 'event').length;

  const handleAddSlot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newSlot.title.trim() || newSlot.endHour <= newSlot.startHour) return;
    addScheduleSlot({
      day,
      venueId: newSlot.venueId,
      title:
        newSlot.kind === 'setup' && !newSlot.title.toLowerCase().startsWith('setup')
          ? `Setup: ${newSlot.title.trim()}`
          : newSlot.title.trim(),
      kind: newSlot.kind,
      startHour: newSlot.startHour,
      endHour: newSlot.endHour,
    });
    setNewSlot({ venueId: 'seminar-a', title: '', kind: 'event', startHour: 11, endHour: 13 });
    setAddOpen(false);
  };

  return (
    <AppShell
      title="Schedule"
      headerRight={
        <>
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            className="h-9 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Add slot
          </button>
        </>
      }
    >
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
                    {state.mapVenues.find((v) => v.id === activeClash.venueId)?.name} (
                    {formatHour(activeClash.startHour)} – {formatHour(activeClash.endHour)})
                  </span>
                </div>
                <p className="mt-1 text-[#4B5563]">{activeClash.clashReason}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setResolveOpen(true)}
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
                {state.mapVenues.map((venue) => {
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
                              <div
                                key={slot.id}
                                style={{ gridColumn: `${startCol} / ${endCol}` }}
                                className={`mx-0.5 flex min-h-[40px] items-center rounded-[5px] px-2 py-1 text-[11px] font-medium leading-[1.2] ${
                                  slot.kind === 'setup'
                                    ? 'border border-dashed border-[#9CA3AF] bg-[#F3F4F6] text-[#374151]'
                                    : 'border border-[#C7D2FE] border-l-[3px] border-l-[#1F4FD8] bg-[#EEF2FF] text-[#111827]'
                                }`}
                                title={`${slot.title} (${formatHour(slot.startHour)} – ${formatHour(slot.endHour)})`}
                              >
                                <span className="break-words">{slot.title}</span>
                              </div>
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
                                  onClick={() => setResolveOpen(true)}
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

        {/* Summary footer note */}
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white px-4 py-3 text-[13px] text-[#4B5563] tabular-nums">
          Day {day} summary: {eventCount} events · {setupCount} setup blocks · {clashes.length}{' '}
          clash{clashes.length === 1 ? '' : 'es'} unresolved. Turnaround buffer default is 30
          minutes between events.
        </div>
      </div>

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
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Add slot
            </button>
          </>
        }
      >
        <form id="add-slot-form" onSubmit={handleAddSlot} className="space-y-3">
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
                {state.mapVenues.map((v) => (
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
                onChange={(e) => setNewSlot({ ...newSlot, startHour: Number(e.target.value) })}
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

      {/* Resolve Clash Modal */}
      <Modal
        open={resolveOpen && Boolean(activeClash)}
        title="Resolve schedule clash"
        subtitle={activeClash?.clashReason}
        onClose={() => setResolveOpen(false)}
      >
        {activeClash && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => {
                resolveScheduleClash(activeClash.id, {
                  venueId: 'seminar-a',
                  startHour: 16,
                  endHour: 17,
                });
                setResolveOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-[6px] border border-[#D1D5DB] bg-white px-4 py-3 text-left hover:border-[#1F4FD8] hover:bg-[#EEF2FF]/60"
            >
              <div>
                <div className="text-[13px] font-semibold text-[#111827]">
                  Move setup to Seminar Hall A (4:00 PM – 5:00 PM)
                </div>
                <div className="mt-0.5 text-[12px] text-[#6B7280]">
                  Seminar Hall A is free after General quiz prelims ends at 4:00 PM.
                </div>
              </div>
              <StatusBadge label="Open slot" tone="green" />
            </button>

            <button
              type="button"
              onClick={() => {
                resolveScheduleClash(activeClash.id, {
                  venueId: activeClash.venueId,
                  startHour: 12,
                  endHour: 13,
                });
                setResolveOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-[6px] border border-[#D1D5DB] bg-white px-4 py-3 text-left hover:border-[#1F4FD8] hover:bg-[#EEF2FF]/60"
            >
              <div>
                <div className="text-[13px] font-semibold text-[#111827]">
                  Shift setup earlier to 12:00 PM – 1:00 PM
                </div>
                <div className="mt-0.5 text-[12px] text-[#6B7280]">
                  Uses the empty lunch window right after Inauguration ceremony.
                </div>
              </div>
              <StatusBadge label="Same venue" tone="amber" />
            </button>
          </div>
        )}
      </Modal>
    </AppShell>
  );
}
