import { useState } from 'react';
import { AlertTriangle, Clock, MapPin, Phone } from 'lucide-react';
import { Modal } from '../components/Modal';
import { StatusBadge } from '../components/StatusBadge';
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

export function VolunteerMobilePage() {
  const { state, markCannotAttend, reinstateVolunteerShift, reportIncident } = useFest();
  const [modalOpen, setModalOpen] = useState(false);
  const [reason, setReason] = useState(REASONS[0]);
  const [incidentOpen, setIncidentOpen] = useState(false);
  const [incidentCategory, setIncidentCategory] = useState<IncidentReport['category']>('Crowd queue');
  const [incidentVenue, setIncidentVenue] = useState('Gate 1 (Main Entry)');
  const [incidentNote, setIncidentNote] = useState('');

  const nextShift = state.volunteerMobileShifts[0];
  const laterShifts = state.volunteerMobileShifts.slice(1);

  const badgeTone = (status: typeof nextShift.status) => {
    if (status === 'Confirmed') return 'green';
    if (status === 'Replacement requested') return 'red';
    return 'amber';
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
          <span className="text-[13px] text-[#6B7280]">{state.festDetails.name}</span>
        </header>

        <main className="space-y-4 p-4">
          {/* Greeting */}
          <div>
            <h1 className="text-[16px] font-semibold text-[#111827]">Siddharth Rao</h1>
            <p className="mt-0.5 text-[13px] text-[#6B7280] tabular-nums">
              {nextShift.dayLabel} · {nextShift.hours} hrs / 6 max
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
                <span>{nextShift.timeRange}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-[#6B7280]" strokeWidth={1.75} />
                <span>{nextShift.venue}</span>
              </div>
            </div>

            {/* Small Flat Schematic Campus Map (zero overlaps) */}
            <div className="drafting-line-grid mt-3.5 rounded-[6px] border border-[#E5E7EB] p-2.5">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 flex h-11 items-center justify-center rounded-[5px] border border-[#D1D5DB] bg-white px-2 text-center text-[11px] font-medium text-[#374151]">
                  Main Ground
                </div>
                <div className="col-span-1 flex h-11 items-center justify-center rounded-[5px] border border-[#D1D5DB] bg-white px-1.5 text-center text-[11px] font-medium text-[#374151]">
                  Auditorium
                </div>

                <div className="flex h-10 items-center justify-center rounded-[5px] border border-[#D1D5DB] bg-white px-1 text-center text-[10px] font-medium leading-tight text-[#374151]">
                  Food Court Lawn
                </div>
                <div className="flex h-10 items-center justify-center rounded-[5px] border border-[#D1D5DB] bg-white px-1 text-center text-[10px] font-medium leading-tight text-[#374151]">
                  Amphitheatre
                </div>
                <div className="flex h-10 items-center justify-center rounded-[5px] border border-[#D1D5DB] bg-white px-1 text-center text-[10px] font-medium leading-tight text-[#374151]">
                  Seminar Hall A
                </div>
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
                    Gate 1 (Main Entry)
                  </span>
                </div>
              </div>
            </div>

            {/* Team Lead Row */}
            <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#E5E7EB] pt-3.5">
              <div className="min-w-0">
                <div className="text-[12px] text-[#6B7280]">Team lead</div>
                <div className="text-[14px] font-semibold text-[#111827]">{nextShift.teamLead}</div>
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
                  Marked unavailable ({nextShift.cannotAttendReason}). {nextShift.teamLead} has been
                  notified to assign a spare volunteer.
                </div>
                <button
                  type="button"
                  onClick={() => reinstateVolunteerShift(nextShift.id)}
                  className="h-11 w-full rounded-[6px] border border-[#D1D5DB] bg-white text-[13px] font-medium text-[#111827] hover:bg-[#F3F4F6]"
                >
                  Undo — I can attend
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="mt-4 h-11 w-full rounded-[6px] border border-[#FECACA] bg-white text-[14px] font-medium text-[#B91C1C] hover:bg-[#FEF2F2]"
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
            <ul className="divide-y divide-[#E5E7EB]">
              {laterShifts.map((shift) => (
                <li key={shift.id} className="flex items-center justify-between gap-2 px-4 py-3">
                  <div className="min-w-0 flex-1 pr-2">
                    <div className="truncate text-[14px] font-semibold text-[#111827]">
                      {shift.role} · {shift.venue}
                    </div>
                    <div className="mt-0.5 text-[12px] text-[#6B7280] tabular-nums">
                      {shift.dayLabel}, {shift.timeRange}
                    </div>
                  </div>
                  <StatusBadge label={shift.status} tone={badgeTone(shift.status)} />
                </li>
              ))}
            </ul>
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
            Report to Gate 1 at 12:45 PM for badge check.
          </p>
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
              className="h-9 rounded-[6px] bg-[#1F4FD8] px-4 text-[13px] font-medium text-white hover:bg-[#1A42B8]"
            >
              Send alert
            </button>
          </>
        }
      >
        <form
          id="report-incident-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!incidentNote.trim()) return;
            reportIncident({
              reporter: 'Siddharth Rao',
              venue: incidentVenue,
              category: incidentCategory,
              note: incidentNote.trim(),
            });
            setIncidentNote('');
            setIncidentOpen(false);
          }}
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
              <option value="Gate 1 (Main Entry)">Gate 1 (Main Entry)</option>
              <option value="Main Ground">Main Ground</option>
              <option value="Auditorium">Auditorium</option>
              <option value="Food Court Lawn">Food Court Lawn</option>
              <option value="Amphitheatre">Amphitheatre</option>
              <option value="Seminar Hall A">Seminar Hall A</option>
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
        open={modalOpen}
        title="Confirm absence"
        subtitle={`${nextShift.role} · ${nextShift.timeRange}`}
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
              onClick={() => {
                markCannotAttend(nextShift.id, reason);
                setModalOpen(false);
              }}
              className="h-9 rounded-[6px] border border-[#FECACA] bg-[#FEF2F2] px-4 text-[13px] font-medium text-[#B91C1C] hover:bg-[#FEE2E2]"
            >
              Notify team lead
            </button>
          </>
        }
      >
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
      </Modal>
    </div>
  );
}
