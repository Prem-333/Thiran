import { useState } from 'react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { useFest } from '../state/FestContext';
import type { ScheduleDay } from '../types/fest';
import { APP_TODAY_LABEL } from '../utils/format';

export function VolunteersPage() {
  const { state, addShift, assignSpareToShift } = useFest();

  const [day, setDay] = useState<ScheduleDay>(1);
  const [roleFilter, setRoleFilter] = useState('all');
  const [unfilledOnly, setUnfilledOnly] = useState(false);

  const [assignShiftId, setAssignShiftId] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [addShiftOpen, setAddShiftOpen] = useState(false);

  const [newShift, setNewShift] = useState({
    role: 'Crowd exit guide',
    venue: 'Gate 3 (Emergency Exit)',
    timeRange: '4:00 PM – 8:00 PM',
    hours: 4,
    required: 3,
    teamLead: 'Priya Menon',
  });

  const dayShifts = state.shifts.filter((s) => s.day === day);
  const roles = Array.from(new Set(dayShifts.map((s) => s.role)));

  const visibleShifts = dayShifts.filter((s) => {
    const matchRole = roleFilter === 'all' || s.role === roleFilter;
    const matchUnfilled = !unfilledOnly || s.assigned < s.required;
    return matchRole && matchUnfilled;
  });

  const unfilledCount = dayShifts.filter((s) => s.assigned < s.required).length;
  const assignShift = state.shifts.find((s) => s.id === assignShiftId) ?? null;

  const handleAddShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (newShift.hours > 6) return;
    addShift({
      day,
      role: newShift.role,
      venue: newShift.venue,
      timeRange: newShift.timeRange,
      hours: newShift.hours,
      assigned: 0,
      required: newShift.required,
      teamLead: newShift.teamLead,
    });
    setAddShiftOpen(false);
  };

  return (
    <AppShell
      title="Volunteers"
      headerRight={
        <>
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <button
            type="button"
            onClick={() => setAddShiftOpen(true)}
            className="h-9 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
          >
            Add shift
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {/* Summary Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
            <div className="text-[12px] font-medium text-[#6B7280]">Total volunteers</div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
              48
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280]">Across 6 teams</div>
          </div>

          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
            <div className="text-[12px] font-medium text-[#6B7280]">Shift cap rule</div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
              6 hrs max
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280]">Per person per day</div>
          </div>

          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
            <div className="text-[12px] font-medium text-[#6B7280]">Spare volunteers</div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
              {state.spareVolunteers.length}
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280]">Available for backup</div>
          </div>

          <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[#6B7280]">Unfilled shifts</span>
              <StatusBadge
                label={unfilledCount > 0 ? 'Action needed' : 'All filled'}
                tone={unfilledCount > 0 ? 'red' : 'green'}
              />
            </div>
            <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
              {unfilledCount}
            </div>
            <div className="mt-0.5 text-[12px] text-[#6B7280]">
              {unfilledCount > 0 ? 'Need assignment' : 'Ready for Day ' + day}
            </div>
          </div>
        </section>

        {/* Day Tabs + Filters */}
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
                onClick={() => {
                  setDay(t.id);
                  setRoleFilter('all');
                }}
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

          <div className="flex items-center gap-4 pb-2">
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="h-8 min-w-[136px] rounded-[6px] border border-[#D1D5DB] bg-white pl-3 text-[13px] text-[#111827]"
            >
              <option value="all">All roles</option>
              {roles.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[#374151]">
              <input
                type="checkbox"
                checked={unfilledOnly}
                onChange={(e) => setUnfilledOnly(e.target.checked)}
                className="h-4 w-4 rounded-[4px] border-[#D1D5DB] accent-[#1F4FD8]"
              />
              <span>Unfilled only</span>
            </label>
          </div>
        </div>

        {/* Shift Schedule Table */}
        <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
          <div className="border-b border-[#E5E7EB] px-4 py-3">
            <h2 className="text-[14px] font-semibold text-[#111827]">Shift schedule</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                  <th className="px-4 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Venue</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Time</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Assigned</th>
                  <th className="px-3 py-2.5">Team lead</th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Hours / person</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB]">
                {visibleShifts.map((shift) => {
                  const shortBy = shift.required - shift.assigned;
                  return (
                    <tr key={shift.id} className="hover:bg-[#F7F8FA]">
                      <td className="px-4 py-3 font-semibold text-[#111827]">{shift.role}</td>
                      <td className="px-3 py-3 text-[#4B5563]">{shift.venue}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                        {shift.timeRange}
                      </td>
                      <td className="px-3 py-3 whitespace-nowrap font-medium text-[#111827] tabular-nums">
                        {shift.assigned} / {shift.required}
                      </td>
                      <td className="px-3 py-3 text-[#4B5563]">{shift.teamLead}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                        {shift.hours} hrs / 6 max
                      </td>
                      <td className="px-3 py-3">
                        <StatusBadge
                          label={shortBy > 0 ? `Unfilled (${shortBy})` : 'Filled'}
                          tone={shortBy > 0 ? 'red' : 'green'}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setAssignError(null);
                            setAssignShiftId(shift.id);
                          }}
                          className="text-[13px] font-medium text-[#1F4FD8] hover:underline"
                        >
                          {shortBy > 0 ? 'Assign' : 'Edit'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {visibleShifts.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-[#6B7280]">
                      No shifts match the selected filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Bottom 2-column grid */}
        <section className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* Team leads */}
          <div className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
            <div className="border-b border-[#E5E7EB] px-4 py-3">
              <h2 className="text-[14px] font-semibold text-[#111827]">Team leads</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                    <th className="px-4 py-2.5">Lead</th>
                    <th className="px-3 py-2.5">Area</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Active shifts</th>
                    <th className="px-4 py-2.5 whitespace-nowrap text-right">Max hrs used</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {state.teamLeads.map((lead) => {
                    const leadShifts = dayShifts.filter((s) => s.teamLead === lead.name);
                    const maxHrs = leadShifts.reduce((m, s) => Math.max(m, s.hours), 0);
                    return (
                      <tr key={lead.id} className="hover:bg-[#F7F8FA]">
                        <td className="px-4 py-3 font-semibold text-[#111827]">{lead.name}</td>
                        <td className="px-3 py-3 text-[#4B5563]">{lead.area}</td>
                        <td className="px-3 py-3 whitespace-nowrap text-[#111827] tabular-nums">
                          {leadShifts.length} shift{leadShifts.length === 1 ? '' : 's'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-right text-[#4B5563] tabular-nums">
                          {maxHrs} hrs / 6
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Spare volunteers */}
          <div className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
            <div className="border-b border-[#E5E7EB] px-4 py-3">
              <h2 className="text-[14px] font-semibold text-[#111827]">Spare volunteers</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                    <th className="px-4 py-2.5">Volunteer</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Year</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Hrs used</th>
                    <th className="px-3 py-2.5">Preferred role</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB]">
                  {state.spareVolunteers.map((sp) => (
                    <tr key={sp.id} className="hover:bg-[#F7F8FA]">
                      <td className="px-4 py-3 font-semibold text-[#111827]">{sp.name}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-[#4B5563]">{sp.year}</td>
                      <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                        {sp.hoursUsed} hrs / 6
                      </td>
                      <td className="px-3 py-3 text-[#4B5563]">{sp.preferredRole}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const target = dayShifts.find((s) => s.assigned < s.required);
                            if (target) {
                              setAssignError(null);
                              setAssignShiftId(target.id);
                            }
                          }}
                          className="text-[13px] font-medium text-[#1F4FD8] hover:underline"
                        >
                          Assign
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>

      {/* Assign Spare Volunteer Modal */}
      <Modal
        open={Boolean(assignShift)}
        title={assignShift ? `Assign volunteer: ${assignShift.role}` : ''}
        subtitle={
          assignShift
            ? `${assignShift.venue} · ${assignShift.timeRange} (${assignShift.hours} hrs)`
            : undefined
        }
        onClose={() => setAssignShiftId(null)}
      >
        {assignShift && (
          <div className="space-y-3">
            {assignError && (
              <div className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-[12px] font-medium text-[#B91C1C]">
                {assignError}
              </div>
            )}
            <p className="text-[12px] text-[#6B7280] tabular-nums">
              Enforcing 6 hrs maximum per volunteer per day. Remaining open spots:{' '}
              <strong className="text-[#111827]">
                {Math.max(0, assignShift.required - assignShift.assigned)}
              </strong>
              .
            </p>
            <ul className="divide-y divide-[#E5E7EB] rounded-[6px] border border-[#E5E7EB]">
              {state.spareVolunteers.map((sp) => {
                const wouldExceed = sp.hoursUsed + assignShift.hours > 6;
                return (
                  <li key={sp.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                    <div>
                      <div className="text-[13px] font-medium text-[#111827]">{sp.name}</div>
                      <div className="text-[12px] text-[#6B7280] tabular-nums">
                        {sp.preferredRole} · {sp.hoursUsed} hrs / 6 used
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const res = assignSpareToShift(sp.id, assignShift.id);
                        if (!res.ok) {
                          setAssignError(res.error || 'Could not assign.');
                        } else {
                          setAssignError(null);
                          setAssignShiftId(null);
                        }
                      }}
                      className={`h-8 rounded-[6px] px-3 text-[12px] font-medium ${
                        wouldExceed
                          ? 'border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                          : 'bg-[#1F4FD8] text-white hover:bg-[#1A42B8]'
                      }`}
                    >
                      {wouldExceed ? 'Over 6h cap' : 'Assign'}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Modal>

      {/* Add Shift Modal */}
      <Modal
        open={addShiftOpen}
        title={`Add Day ${day} shift`}
        onClose={() => setAddShiftOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddShiftOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-shift-form"
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Add shift
            </button>
          </>
        }
      >
        <form id="add-shift-form" onSubmit={handleAddShift} className="space-y-3">
          <div>
            <label htmlFor="sh-role" className="block text-[13px] font-medium text-[#111827]">
              Role
            </label>
            <input
              id="sh-role"
              required
              value={newShift.role}
              onChange={(e) => setNewShift({ ...newShift, role: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sh-venue" className="block text-[13px] font-medium text-[#111827]">
                Venue
              </label>
              <input
                id="sh-venue"
                value={newShift.venue}
                onChange={(e) => setNewShift({ ...newShift, venue: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
            <div>
              <label htmlFor="sh-time" className="block text-[13px] font-medium text-[#111827]">
                Time range
              </label>
              <input
                id="sh-time"
                value={newShift.timeRange}
                onChange={(e) => setNewShift({ ...newShift, timeRange: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="sh-hrs" className="block text-[13px] font-medium text-[#111827]">
                Hours (max 6)
              </label>
              <input
                id="sh-hrs"
                type="number"
                min={1}
                max={6}
                value={newShift.hours}
                onChange={(e) => setNewShift({ ...newShift, hours: Number(e.target.value) || 1 })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sh-req" className="block text-[13px] font-medium text-[#111827]">
                Required
              </label>
              <input
                id="sh-req"
                type="number"
                min={1}
                value={newShift.required}
                onChange={(e) => setNewShift({ ...newShift, required: Number(e.target.value) || 1 })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sh-lead" className="block text-[13px] font-medium text-[#111827]">
                Team lead
              </label>
              <select
                id="sh-lead"
                value={newShift.teamLead}
                onChange={(e) => setNewShift({ ...newShift, teamLead: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-2 text-[13px]"
              >
                {state.teamLeads.map((l) => (
                  <option key={l.id} value={l.name}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
