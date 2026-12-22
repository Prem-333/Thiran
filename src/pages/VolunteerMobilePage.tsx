import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, AlertTriangle, Clock, LogOut, MapPin, Phone } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
import { ApiError } from '../data/apiClient';
import {
  fetchVolunteerPortalApi,
  markCannotAttendApi,
  reinstateAssignmentApi,
  reportIncidentApi,
  type AssignmentStatus,
  type VolunteerPortalPayload,
} from '../data/volunteersApi';
import { useAuth } from '../state/AuthContext';
import { useFest } from '../state/FestContext';
import type { IncidentReport } from '../types/fest';

const REASONS = [
  'Class or exam clash',
  'Medical / feeling unwell',
  'Travel delay',
  'Personal emergency',
];

const INCIDENT_CATEGORIES: IncidentReport['category'][] = [
  'Power issue',
  'Crowd queue',
  'Medical help',
  'Missing gear',
];

function badgeTone(status: AssignmentStatus) {
  if (status === 'Confirmed') return 'green';
  if (status === 'Replacement requested') return 'red';
  return 'amber';
}

function formatDayLabel(startDateIso: string, day: number): string {
  if (!startDateIso) return `Day ${day}`;
  const base = new Date(`${startDateIso}T00:00:00`);
  if (Number.isNaN(base.getTime())) return `Day ${day}`;
  base.setDate(base.getDate() + (day - 1));
  const formatted = base.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: day === 1 ? 'numeric' : undefined,
  });
  return `Day ${day} · ${formatted}`;
}

export function VolunteerMobilePage() {
  const { activeFestId, user, logout } = useAuth();
  const { showToast } = useFest();
  const navigate = useNavigate();

  const [portal, setPortal] = useState<VolunteerPortalPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incidentCategory, setIncidentCategory] = useState<IncidentReport['category']>('Crowd queue');
  const [incidentVenue, setIncidentVenue] = useState('Gate 1 (Main Entry)');
  const [incidentNote, setIncidentNote] = useState('');

  const loadPortal = useCallback(async (festId: string) => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await fetchVolunteerPortalApi(festId);
      setPortal(data);
      if (data.shifts[0]?.venue) {
        setIncidentVenue(data.shifts[0].venue);
      }
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : 'Unable to load your shifts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!activeFestId) {
      setLoading(false);
      return;
    }
    void loadPortal(activeFestId);
  }, [activeFestId, loadPortal]);

  const shifts = portal?.shifts ?? [];
  const nextShift = shifts[0] ?? null;
  const laterShifts = shifts.slice(1);
  const activeDayHours = nextShift
    ? shifts
        .filter((s) => s.day === nextShift.day && s.status !== 'Replacement requested')
        .reduce((sum, s) => sum + s.hours, 0)
    : 0;

  const locationOptions = Array.from(
    new Set([
      ...(nextShift ? [nextShift.venue] : []),
      'Gate 1 (Main Entry)',
      ...(portal?.venues.map((v) => v.name) ?? []),
      'Gate 3 (Emergency Exit)',
    ])
  );

  const handleMarkCannotAttend = async () => {
    if (!activeFestId || !nextShift || busy) return;
    setBusy(true);
    try {
      const updated = await markCannotAttendApi(activeFestId, nextShift.assignmentId, reason);
      setPortal(updated);
      setModalOpen(false);
      showToast('Team lead notified. Replacement requested.', 'amber');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not update shift.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleReinstate = async () => {
    if (!activeFestId || !nextShift || busy) return;
    setBusy(true);
    try {
      const updated = await reinstateAssignmentApi(activeFestId, nextShift.assignmentId);
      setPortal(updated);
      showToast('Shift confirmed again.', 'green');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not reinstate shift.', 'red');
    } finally {
      setBusy(false);
    }
  };

  const handleReportIncident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFestId || !incidentNote.trim() || busy) return;
    setBusy(true);
    try {
      await reportIncidentApi(activeFestId, {
        venue: incidentVenue,
        category: incidentCategory,
        note: incidentNote.trim(),
      });
      setIncidentNote('');
      setIncidentOpen(false);
      showToast('Live incident sent to Admin Watch.', 'amber');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Could not send incident.', 'red');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <div className="mx-auto min-h-screen w-full max-w-[420px] bg-[#F7F8FA] md:border-x md:border-[#E5E7EB]">
        {/* Mobile Top Bar */}
        <header className="flex h-[52px] items-center justify-between border-b border-[#E5E7EB] bg-white px-4">
          <div className="flex items-center gap-2">
            <span className="h-4 w-4 rounded-[3px] bg-[#1F4FD8]" aria-hidden="true" />
            <span className="text-[16px] font-semibold tracking-[-0.01em] text-[#111827]">
              FestPilot
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[13px] text-[#6B7280]">{portal?.fest.name || 'Volunteer'}</span>
            <button
              type="button"
              aria-label="Sign out"
              title="Sign out"
              onClick={() => {
                void logout().then(() => {
                  showToast('Signed out.', 'neutral');
                  navigate('/login');
                });
              }}
              className="flex h-8 w-8 items-center justify-center rounded-[6px] text-[#6B7280] hover:bg-[#F3F4F6] hover:text-[#111827]"
            >
              <LogOut className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </header>

        <main className="space-y-4 p-4">
          {!activeFestId ? (
            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-6 text-center">
              <p className="text-[14px] font-semibold text-[#111827]">No fest linked yet</p>
              <p className="mt-1 text-[13px] text-[#6B7280]">
                Ask your fest organiser to link {user?.email} to a volunteer profile.
              </p>
            </div>
          ) : loading ? (
            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-8 text-center text-[13px] text-[#6B7280]">
              Loading your shifts…
            </div>
          ) : loadError ? (
            <div className="rounded-[6px] border border-[#FECACA] bg-white p-5">
              <div className="flex items-start gap-2 text-[13px] font-medium text-[#B91C1C]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{loadError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadPortal(activeFestId)}
                className="mt-4 h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
              >
                Retry
              </button>
            </div>
          ) : !nextShift || !portal ? (
            <div className="rounded-[6px] border border-[#E5E7EB] bg-white p-6 text-center">
              <h1 className="text-[16px] font-semibold text-[#111827]">
                {portal?.volunteer.name || user?.fullName || 'Volunteer'}
              </h1>
              <p className="mt-1.5 text-[13px] text-[#6B7280]">
                No shifts assigned to you yet for {portal?.fest.name}.
              </p>
            </div>
          ) : (
            <>
              {/* Greeting */}
              <div>
                <h1 className="text-[16px] font-semibold text-[#111827]">{portal.volunteer.name}</h1>
                <p className="mt-0.5 text-[13px] text-[#6B7280] tabular-nums">
                  {formatDayLabel(portal.fest.startDate, nextShift.day)} · {activeDayHours} hrs / 6 max
                </p>
              </div>

              {/* Next Shift Card */}
              <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#6B7280]">
                    Next shift
                  </span>
                  <StatusBadge label={nextShift.status} tone={badgeTone(nextShift.status)} />
                </div>

                <h2 className="mt-2 text-[18px] font-semibold text-[#111827]">{nextShift.role}</h2>

                <div className="mt-2.5 space-y-1.5 text-[13px] text-[#374151]">
                  <div className="flex items-center gap-2 tabular-nums">
                    <Clock className="h-4 w-4 shrink-0 text-[#6B7280]" strokeWidth={1.75} />
                    <span>
                      {nextShift.timeRange} ({nextShift.hours} hrs)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-[#6B7280]" strokeWidth={1.75} />
                    <span>{nextShift.venue}</span>
                  </div>
                </div>

                {/* Small Flat Schematic Campus Map (zero overlaps) */}
                <div className="drafting-line-grid mt-3.5 rounded-[6px] border border-[#E5E7EB] p-2.5">
                  <div className="grid grid-cols-3 gap-2">
                    {portal.venues.map((v, idx) => {
                      const isTarget =
                        nextShift.venueId === v.id ||
                        nextShift.venue.toLowerCase().includes(v.name.toLowerCase());
                      return (
                        <div
                          key={v.id}
                          className={`${
                            idx === 0 ? 'col-span-2 h-11 text-[11px]' : 'h-10 text-[10px]'
                          } flex items-center justify-center rounded-[5px] border px-1.5 text-center font-medium leading-tight ${
                            isTarget
                              ? 'border-[#1F4FD8] bg-[#EEF2FF] text-[#1F4FD8]'
                              : 'border-[#D1D5DB] bg-white text-[#374151]'
                          }`}
                        >
                          {v.name}
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 border-t border-dashed border-[#D1D5DB] pt-2">
                    <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#6B7280]">
                      <span className="h-2 w-2 rounded-full bg-[#9CA3AF]" />
                      Gate 3 Exit
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-[4px] border border-[#C7D2FE] bg-[#EEF2FF] px-1.5 py-0.5 text-[10px] font-medium text-[#1F4FD8]">
                        You are here
                      </span>
                      <span className="inline-flex items-center gap-1 rounded-[4px] bg-[#1F4FD8] px-2 py-0.5 text-[10px] font-medium text-white">
                        <span className="h-1.5 w-1.5 rounded-full bg-white" />
                        {nextShift.venue}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Team Lead Row */}
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#E5E7EB] pt-3.5">
                  <div className="min-w-0">
                    <div className="text-[12px] text-[#6B7280]">Team lead</div>
                    <div className="text-[14px] font-semibold text-[#111827]">
                      {nextShift.teamLead}
                    </div>
                    <div className="text-[12px] text-[#6B7280]">{nextShift.teamLeadRole}</div>
                  </div>
                  <a
                    href={`tel:${nextShift.teamLeadPhone.replace(/\s+/g, '')}`}
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
                  >
                    <Phone className="h-4 w-4" strokeWidth={1.75} />
                    <span>Call</span>
                  </a>
                </div>

                {/* Cannot attend */}
                {nextShift.status === 'Replacement requested' ? (
                  <div className="mt-4 space-y-2">
                    <div className="rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-3 py-2.5 text-[12px] text-[#B91C1C]">
                      Marked unavailable ({nextShift.cannotAttendReason}). {nextShift.teamLead} has
                      been notified to assign a spare volunteer.
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleReinstate()}
                      className="h-11 w-full rounded-[6px] border border-[#D1D5DB] bg-white text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6] disabled:opacity-60"
                    >
                      {busy ? 'Updating…' : 'Undo — I can attend'}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setModalOpen(true)}
                    className="mt-4 h-11 w-full rounded-[6px] border border-[#FECACA] bg-white text-[14px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-60"
                  >
                    I cannot attend
                  </button>
                )}
              </section>

              {/* Later Shifts Card */}
              <section className="overflow-hidden rounded-[6px] border border-[#E5E7EB] bg-white">
                <div className="flex items-center justify-between border-b border-[#E5E7EB] px-4 py-3">
                  <h2 className="text-[14px] font-semibold text-[#111827]">Later shifts</h2>
                  <span className="text-[12px] text-[#6B7280] tabular-nums">
                    {laterShifts.length} upcoming
                  </span>
                </div>
                {laterShifts.length === 0 ? (
                  <div className="px-4 py-6 text-center text-[13px] text-[#6B7280]">
                    No additional upcoming shifts assigned.
                  </div>
                ) : (
                  <ul className="divide-y divide-[#E5E7EB]">
                    {laterShifts.map((shift) => (
                      <li key={shift.assignmentId} className="flex items-center justify-between gap-2 px-4 py-3">
                        <div className="min-w-0 flex-1 pr-2">
                          <div className="truncate text-[14px] font-semibold text-[#111827]">
                            {shift.role} · {shift.venue}
                          </div>
                          <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
                            {formatDayLabel(portal.fest.startDate, shift.day)}, {shift.timeRange} (
                            {shift.hours} hrs)
                          </div>
                        </div>
                        <StatusBadge label={shift.status} tone={badgeTone(shift.status)} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Live Incident Reporting */}
              <section className="rounded-[6px] border border-[#E5E7EB] bg-white p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="text-[14px] font-semibold text-[#111827]">Live incident</h2>
                    <p className="mt-0.5 text-[12px] text-[#6B7280]">
                      Send an issue directly to the Admin Watch feed.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIncidentOpen(true)}
                    className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                  >
                    <AlertTriangle className="h-3.5 w-3.5 text-[#92400E]" strokeWidth={1.75} />
                    <span>Report issue</span>
                  </button>
                </div>
              </section>

              <p className="pb-4 pt-1 text-center text-[12px] text-[#6B7280]">
                Report to {nextShift.venue} 15 minutes before shift start for badge check.
              </p>
            </>
          )}
        </main>
      </div>

      {/* Report Incident Modal */}
      <Modal
        open={incidentOpen}
        title="Report live incident"
        onClose={() => setIncidentOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setIncidentOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="report-incident-form"
              disabled={busy}
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8] disabled:opacity-60"
            >
              {busy ? 'Sending…' : 'Send alert'}
            </button>
          </>
        }
      >
        <form
          id="report-incident-form"
          onSubmit={(e) => void handleReportIncident(e)}
          className="space-y-3"
        >
          <div>
            <label htmlFor="inc-cat" className="block text-[13px] font-medium text-[#111827]">
              Issue type
            </label>
            <select
              id="inc-cat"
              value={incidentCategory}
              onChange={(e) => setIncidentCategory(e.target.value as IncidentReport['category'])}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
            >
              {INCIDENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inc-venue" className="block text-[13px] font-medium text-[#111827]">
              Location
            </label>
            <select
              id="inc-venue"
              value={incidentVenue}
              onChange={(e) => setIncidentVenue(e.target.value)}
              className="mt-1 h-9 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px]"
            >
              {locationOptions.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="inc-note" className="block text-[13px] font-medium text-[#111827]">
              What happened
            </label>
            <textarea
              id="inc-note"
              required
              rows={3}
              placeholder="e.g. Gate 1 scanner queue backed up past 15 mins..."
              value={incidentNote}
              onChange={(e) => setIncidentNote(e.target.value)}
              className="mt-1 w-full rounded-[6px] border border-[#D1D5DB] p-2.5 text-[13px]"
            />
          </div>
        </form>
      </Modal>

      {/* Confirm Cannot Attend Modal */}
      <Modal
        open={modalOpen && Boolean(nextShift)}
        title="Confirm absence"
        subtitle={nextShift ? `${nextShift.role} · ${nextShift.timeRange}` : undefined}
        onClose={() => setModalOpen(false)}
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="h-9 rounded-[6px] border border-[#D1D5DB] bg-white px-4 text-[13px] font-medium text-[#111827]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleMarkCannotAttend()}
              className="h-9 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-4 text-[13px] font-medium text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-60"
            >
              {busy ? 'Sending…' : 'Notify team lead'}
            </button>
          </>
        }
      >
        {nextShift && (
          <div className="space-y-3">
            <p className="text-[13px] text-[#4B5563]">
              Select a reason so {nextShift.teamLead} can assign a spare volunteer quickly.
            </p>
            <select
              aria-label="Reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="h-10 w-full rounded-[6px] border border-[#D1D5DB] bg-white px-3 text-[13px] text-[#111827]"
            >
              {REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        )}
      </Modal>
    </div>
  );
}
