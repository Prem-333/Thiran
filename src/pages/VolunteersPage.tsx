import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { AppShell } from '../components/AppShell';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import {
  assignVolunteerToShiftApi,
  createShiftApi,
  createTeamLeadApi,
  createVolunteerApi,
  fetchOrganiserVolunteersApi,
  linkVolunteerAccountApi,
  unassignVolunteerFromShiftApi,
  type ApiShiftView,
  type ApiTeamLead,
  type ApiVolunteerRow,
} from '../data/volunteersApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type { ScheduleDay } from '../types/fest';
import { APP_TODAY_LABEL } from '../utils/format';

export function VolunteersPage() {
  const { activeFestId } = useAuth();
  const { syncVolunteersData, showToast } = useFest();

  const [day, setDay] = useState<ScheduleDay>(1);
  const [roleFilter, setRoleFilter] = useState('all');
  const [unfilledOnly, setUnfilledOnly] = useState(false);

  const [shifts, setShifts] = useState<ApiShiftView[]>([]);
  const [teamLeads, setTeamLeads] = useState<ApiTeamLead[]>([]);
  const [volunteers, setVolunteers] = useState<ApiVolunteerRow[]>([]);
  const [loading, setLoading] = useState(Boolean(activeFestId));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [assignShiftId, setAssignShiftId] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [addShiftOpen, setAddShiftOpen] = useState(false);
  const [addVolunteerOpen, setAddVolunteerOpen] = useState(false);
  const [addLeadOpen, setAddLeadOpen] = useState(false);
  const [linkVol, setLinkVol] = useState<ApiVolunteerRow | null>(null);

  const [newShift, setNewShift] = useState({
    role: 'Crowd exit guide',
    venue: 'Gate 3 (Emergency Exit)',
    timeRange: '4:00 PM – 8:00 PM',
    hours: 4,
    required: 3,
    teamLeadId: '',
  });

  const [newVolunteer, setNewVolunteer] = useState({
    name: '',
    year: '2nd year',
    preferredRole: 'Gate check-in',
    phone: '+91 ',
  });

  const [newLead, setNewLead] = useState({
    name: '',
    area: 'Safety & Gates',
    phone: '+91 ',
  });

  const [linkForm, setLinkForm] = useState({
    email: '',
    password: '',
  });

  const loadData = useCallback(
    async (festId: string, activeDay: ScheduleDay) => {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetchOrganiserVolunteersApi(festId, activeDay);
        setShifts(res.shifts);
        setTeamLeads(res.teamLeads);
        setVolunteers(res.volunteers);
        syncVolunteersData(res);
        if (res.teamLeads.length > 0) {
          setNewShift((prev) => ({
            ...prev,
            teamLeadId:
              prev.teamLeadId && res.teamLeads.some((l) => l.id === prev.teamLeadId)
                ? prev.teamLeadId
                : res.teamLeads[0].id,
          }));
        }
      } catch (err) {
        setLoadError(err instanceof ApiError ? err.message : 'Unable to load volunteer shifts.');
      } finally {
        setLoading(false);
      }
    },
    [syncVolunteersData]
  );

  useEffect(() => {
    if (!activeFestId) {
      setLoading(false);
      return;
    }
    void loadData(activeFestId, day);
  }, [activeFestId, day, loadData]);

  const spareVolunteers = volunteers.filter((v) => v.isSpare);
  const roles = Array.from(new Set(shifts.map((s) => s.role)));

  const visibleShifts = shifts.filter((s) => {
    const matchRole = roleFilter === 'all' || s.role === roleFilter;
    const matchUnfilled = !unfilledOnly || s.assignedCount < s.requiredCount;
    return matchRole && matchUnfilled;
  });

  const unfilledCount = shifts.filter((s) => s.assignedCount < s.requiredCount).length;
  const assignShift = shifts.find((s) => s.id === assignShiftId) ?? null;

  const handleAddShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFestId || busy || newShift.hours > 6 || !newShift.teamLeadId) return;
    setBusy(true);
    try {
      const res = await createShiftApi(activeFestId, {
        day,
        role: newShift.role,
        venueLabel: newShift.venue,
        timeRange: newShift.timeRange,
        hours: newShift.hours,
        requiredCount: newShift.required,
        teamLeadId: newShift.teamLeadId,
      });
      setShifts(res.shifts);
      setTeamLeads(res.teamLeads);
      setVolunteers(res.volunteers);
      syncVolunteersData(res);
      setAddShiftOpen(false);
      showToast('Shift added.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not add shift.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleAssign = async (volunteer: ApiVolunteerRow, shift: ApiShiftView) => {
    if (!activeFestId || busy) return;
    setBusy(true);
    setAssignError(null);
    try {
      await assignVolunteerToShiftApi(activeFestId, shift.id, volunteer.id);
      await loadData(activeFestId, day);
      showToast(`Assigned ${volunteer.name} to ${shift.role}.`, 'green');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not assign volunteer.';
      setAssignError(msg);
      showToast(msg, 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleUnassign = async (volunteerId: string, volunteerName: string, shift: ApiShiftView) => {
    if (!activeFestId || busy) return;
    setBusy(true);
    setAssignError(null);
    try {
      await unassignVolunteerFromShiftApi(activeFestId, shift.id, volunteerId);
      await loadData(activeFestId, day);
      showToast(`Removed ${volunteerName} from ${shift.role}.`, 'neutral');
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Could not remove volunteer.';
      setAssignError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleAddVolunteer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFestId || busy || !newVolunteer.name.trim()) return;
    setBusy(true);
    try {
      await createVolunteerApi(activeFestId, {
        name: newVolunteer.name.trim(),
        year: newVolunteer.year,
        preferredRole: newVolunteer.preferredRole,
        phone: newVolunteer.phone,
        isSpare: true,
      });
      setNewVolunteer({ name: '', year: '2nd year', preferredRole: 'Gate check-in', phone: '+91 ' });
      setAddVolunteerOpen(false);
      await loadData(activeFestId, day);
      showToast('Spare volunteer added.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not add volunteer.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleAddTeamLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFestId || busy || !newLead.name.trim()) return;
    setBusy(true);
    try {
      await createTeamLeadApi(activeFestId, newLead);
      setNewLead({ name: '', area: 'Safety & Gates', phone: '+91 ' });
      setAddLeadOpen(false);
      await loadData(activeFestId, day);
      showToast('Team lead added.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not add team lead.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFestId || !linkVol || busy || !linkForm.email.trim()) return;
    setBusy(true);
    try {
      await linkVolunteerAccountApi(activeFestId, linkVol.id, {
        email: linkForm.email.trim(),
        password: linkForm.password.trim() || undefined,
      });
      setLinkVol(null);
      setLinkForm({ email: '', password: '' });
      await loadData(activeFestId, day);
      showToast(`Login linked for ${linkVol.name}.`, 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not link volunteer account.', 'red');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell
      title="Volunteers"
      headerRight={
        <>
          <span className="text-[13px] text-[#6B7280] tabular-nums">{APP_TODAY_LABEL}</span>
          <button
            type="button"
            disabled={!activeFestId || teamLeads.length === 0}
            onClick={() => setAddShiftOpen(true)}
            className="h-9 rounded-[6px] bg-[#1F4FD8] px-3.5 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-50"
          >
            Add shift
          </button>
        </>
      }
    >
      {!activeFestId ? (
        <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center">
          <h2 className="text-[15px] font-semibold text-[#111827]">No active fest</h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Complete Step 1 (Fest details) before managing volunteer shifts.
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
          Loading volunteers and shifts…
        </div>
      ) : loadError ? (
        <div className="rounded-[6px] border border-[#FECACA] bg-white p-6">
          <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadData(activeFestId, day)}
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
              <div className="text-[12px] font-medium text-[#6B7280]">Total volunteers</div>
              <div className="mt-1.5 text-[24px] font-semibold leading-8 text-[#111827] tabular-nums">
                {volunteers.length}
              </div>
              <div className="mt-0.5 text-[12px] text-[#6B7280]">
                {volunteers.filter((v) => v.userId).length} linked to login
              </div>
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
                {spareVolunteers.length}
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
                    const shortBy = shift.requiredCount - shift.assignedCount;
                    return (
                      <tr key={shift.id} className="hover:bg-[#F7F8FA]">
                        <td className="px-4 py-3 font-semibold text-[#111827]">
                          <div>{shift.role}</div>
                          {shift.replacementRequests.length > 0 && (
                            <div className="mt-0.5 text-[11px] font-medium text-[#B91C1C]">
                              {shift.replacementRequests.length} replacement requested
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-[#4B5563]">{shift.venueLabel}</td>
                        <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                          {shift.timeRange}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap font-medium text-[#111827] tabular-nums">
                          {shift.assignedCount} / {shift.requiredCount}
                        </td>
                        <td className="px-3 py-3 text-[#4B5563]">{shift.teamLeadName}</td>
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
                        {shifts.length === 0
                          ? `No shifts created for Day ${day} yet.`
                          : 'No shifts match the selected filters.'}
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
              <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
                <h2 className="text-[14px] font-semibold text-[#111827]">Team leads</h2>
                <button
                  type="button"
                  onClick={() => setAddLeadOpen(true)}
                  className="text-[12px] font-medium text-[#1F4FD8] hover:underline"
                >
                  + Add lead
                </button>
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
                    {teamLeads.map((lead) => {
                      const leadShifts = shifts.filter((s) => s.teamLeadId === lead.id);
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
                    {teamLeads.length === 0 && (
                      <tr>
                        <td colSpan={4} className="px-4 py-6 text-center text-[#6B7280]">
                          No team leads added yet. Add a team lead before adding shifts.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Spare volunteers */}
            <div className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
              <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
                <h2 className="text-[14px] font-semibold text-[#111827]">Spare volunteers</h2>
                <button
                  type="button"
                  onClick={() => setAddVolunteerOpen(true)}
                  className="text-[12px] font-medium text-[#1F4FD8] hover:underline"
                >
                  + Add spare
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] bg-[#F7F8FA] text-[12px] font-medium text-[#4B5563]">
                      <th className="px-4 py-2.5">Volunteer</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Year</th>
                      <th className="px-3 py-2.5 whitespace-nowrap">Day {day} hrs</th>
                      <th className="px-3 py-2.5">Preferred role</th>
                      <th className="px-4 py-2.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB]">
                    {spareVolunteers.map((sp) => (
                      <tr key={sp.id} className="hover:bg-[#F7F8FA]">
                        <td className="px-4 py-3 font-semibold text-[#111827]">
                          <div>{sp.name}</div>
                          {sp.email && (
                            <div className="text-[11px] font-normal text-[#6B7280]">{sp.email}</div>
                          )}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-[#4B5563]">
                          {sp.year || '—'}
                        </td>
                        <td className="px-3 py-3 whitespace-nowrap text-[#4B5563] tabular-nums">
                          {sp.hoursUsed} hrs / 6
                        </td>
                        <td className="px-3 py-3 text-[#4B5563]">{sp.preferredRole || 'General'}</td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setLinkVol(sp);
                                setLinkForm({ email: sp.email || '', password: '' });
                              }}
                              className="text-[12px] font-medium text-[#4B5563] hover:text-[#111827] hover:underline"
                            >
                              {sp.userId ? 'Linked' : 'Link login'}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const target =
                                  shifts.find((s) => s.assignedCount < s.requiredCount) || shifts[0];
                                if (target) {
                                  setAssignError(null);
                                  setAssignShiftId(target.id);
                                } else {
                                  showToast('Create a shift on this day first.', 'amber');
                                }
                              }}
                              className="text-[13px] font-medium text-[#1F4FD8] hover:underline"
                            >
                              Assign
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {spareVolunteers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-4 py-6 text-center text-[#6B7280]">
                          No spare volunteers listed yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Assign / Manage Shift Modal */}
      <Modal
        open={Boolean(assignShift)}
        title={assignShift ? `Manage shift: ${assignShift.role}` : ''}
        subtitle={
          assignShift
            ? `${assignShift.venueLabel} · ${assignShift.timeRange} (${assignShift.hours} hrs)`
            : undefined
        }
        onClose={() => setAssignShiftId(null)}
      >
        {assignShift && (
          <div className="space-y-4">
            {assignError && (
              <div className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-[12px] font-medium text-[#B91C1C]">
                {assignError}
              </div>
            )}

            {assignShift.replacementRequests.length > 0 && (
              <div className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-[12px] text-[#B91C1C]">
                <div className="font-semibold">Replacement requested</div>
                {assignShift.replacementRequests.map((rep) => (
                  <div key={rep.id} className="mt-1">
                    {rep.name} — {rep.reason || 'Unavailable'}
                  </div>
                ))}
              </div>
            )}

            {assignShift.assignedVolunteers.length > 0 && (
              <div>
                <div className="mb-1.5 text-[12px] font-medium text-[#6B7280]">
                  Currently assigned ({assignShift.assignedCount} / {assignShift.requiredCount})
                </div>
                <ul className="divide-y divide-[#E5E7EB] rounded-[6px] border border-[#E5E7EB]">
                  {assignShift.assignedVolunteers.map((av) => (
                    <li
                      key={av.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-[13px]"
                    >
                      <span className="font-medium text-[#111827]">
                        {av.name}{' '}
                        <span className="text-[11px] font-normal text-[#6B7280]">
                          ({av.status})
                        </span>
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleUnassign(av.id, av.name, assignShift)}
                        className="text-[12px] font-medium text-[#B91C1C] hover:underline disabled:opacity-50"
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div>
              <p className="mb-2 text-[12px] text-[#6B7280] tabular-nums">
                Enforcing 6 hrs maximum per volunteer per day. Remaining open spots:{' '}
                <strong className="text-[#111827]">
                  {Math.max(0, assignShift.requiredCount - assignShift.assignedCount)}
                </strong>
                .
              </p>
              <ul className="max-h-[260px] divide-y divide-[#E5E7EB] overflow-y-auto rounded-[6px] border border-[#E5E7EB]">
                {spareVolunteers.map((sp) => {
                  const alreadyOnShift = assignShift.assignedVolunteers.some(
                    (a) => a.id === sp.id
                  );
                  const wouldExceed = sp.hoursUsed + assignShift.hours > 6;
                  return (
                    <li key={sp.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                      <div>
                        <div className="text-[13px] font-medium text-[#111827]">{sp.name}</div>
                        <div className="text-[12px] text-[#6B7280] tabular-nums">
                          {sp.preferredRole || 'General'} · {sp.hoursUsed} hrs / 6 used on Day {day}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy || alreadyOnShift}
                        onClick={() => void handleAssign(sp, assignShift)}
                        className={`h-8 rounded-[6px] px-3 text-[12px] font-medium disabled:opacity-50 ${
                          alreadyOnShift
                            ? 'border border-[#E5E7EB] bg-[#F3F4F6] text-[#6B7280]'
                            : wouldExceed
                            ? 'border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]'
                            : 'bg-[#1F4FD8] text-white hover:bg-[#1A42B8]'
                        }`}
                      >
                        {alreadyOnShift ? 'Assigned' : wouldExceed ? 'Over 6h cap' : 'Assign'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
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
              disabled={busy}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              {busy ? 'Adding…' : 'Add shift'}
            </button>
          </>
        }
      >
        <form id="add-shift-form" onSubmit={(e) => void handleAddShift(e)} className="space-y-3">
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
                required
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
                required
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
                onChange={(e) =>
                  setNewShift({ ...newShift, required: Number(e.target.value) || 1 })
                }
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px] tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sh-lead" className="block text-[13px] font-medium text-[#111827]">
                Team lead
              </label>
              <select
                id="sh-lead"
                value={newShift.teamLeadId}
                onChange={(e) => setNewShift({ ...newShift, teamLeadId: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-2 text-[13px]"
              >
                {teamLeads.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </form>
      </Modal>

      {/* Add Spare Volunteer Modal */}
      <Modal
        open={addVolunteerOpen}
        title="Add spare volunteer"
        onClose={() => setAddVolunteerOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddVolunteerOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-vol-form"
              disabled={busy}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              Add volunteer
            </button>
          </>
        }
      >
        <form id="add-vol-form" onSubmit={(e) => void handleAddVolunteer(e)} className="space-y-3">
          <div>
            <label htmlFor="vol-name" className="block text-[13px] font-medium text-[#111827]">
              Full name
            </label>
            <input
              id="vol-name"
              required
              placeholder="e.g. Rohan Verma"
              value={newVolunteer.name}
              onChange={(e) => setNewVolunteer({ ...newVolunteer, name: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="vol-year" className="block text-[13px] font-medium text-[#111827]">
                Year
              </label>
              <input
                id="vol-year"
                value={newVolunteer.year}
                onChange={(e) => setNewVolunteer({ ...newVolunteer, year: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
            <div>
              <label htmlFor="vol-role" className="block text-[13px] font-medium text-[#111827]">
                Preferred role
              </label>
              <input
                id="vol-role"
                value={newVolunteer.preferredRole}
                onChange={(e) =>
                  setNewVolunteer({ ...newVolunteer, preferredRole: e.target.value })
                }
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Add Team Lead Modal */}
      <Modal
        open={addLeadOpen}
        title="Add team lead"
        onClose={() => setAddLeadOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddLeadOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-lead-form"
              disabled={busy}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              Add lead
            </button>
          </>
        }
      >
        <form id="add-lead-form" onSubmit={(e) => void handleAddTeamLead(e)} className="space-y-3">
          <div>
            <label htmlFor="lead-name" className="block text-[13px] font-medium text-[#111827]">
              Name
            </label>
            <input
              id="lead-name"
              required
              value={newLead.name}
              onChange={(e) => setNewLead({ ...newLead, name: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="lead-area" className="block text-[13px] font-medium text-[#111827]">
                Area
              </label>
              <input
                id="lead-area"
                required
                value={newLead.area}
                onChange={(e) => setNewLead({ ...newLead, area: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
            <div>
              <label htmlFor="lead-phone" className="block text-[13px] font-medium text-[#111827]">
                Phone
              </label>
              <input
                id="lead-phone"
                required
                value={newLead.phone}
                onChange={(e) => setNewLead({ ...newLead, phone: e.target.value })}
                className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Link Login Account Modal */}
      <Modal
        open={Boolean(linkVol)}
        title={linkVol ? `Link login: ${linkVol.name}` : ''}
        subtitle="Link a volunteer record to a college email login so they can view their shifts on /volunteer."
        onClose={() => setLinkVol(null)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setLinkVol(null)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="link-vol-form"
              disabled={busy}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              Link account
            </button>
          </>
        }
      >
        <form id="link-vol-form" onSubmit={(e) => void handleLinkAccount(e)} className="space-y-3">
          <div>
            <label htmlFor="link-email" className="block text-[13px] font-medium text-[#111827]">
              College email
            </label>
            <input
              id="link-email"
              type="email"
              required
              placeholder="volunteer@college.edu"
              value={linkForm.email}
              onChange={(e) => setLinkForm({ ...linkForm, email: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
          <div>
            <label htmlFor="link-pwd" className="block text-[13px] font-medium text-[#111827]">
              Initial password (for new accounts, min 8 chars)
            </label>
            <input
              id="link-pwd"
              type="password"
              placeholder="Defaults to Volunteer2027! if omitted"
              value={linkForm.password}
              onChange={(e) => setLinkForm({ ...linkForm, password: e.target.value })}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] px-3 text-[13px]"
            />
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
