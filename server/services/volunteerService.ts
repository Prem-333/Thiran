import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { HttpError, requireFestMember, requireOrganiser, requireVolunteerRecord } from '../auth/access.ts';
import { queryAll, queryOne, withImmediateTransaction } from '../db/database.ts';
import { hashPassword } from '../auth/crypto.ts';

export type AssignmentStatus = 'Confirmed' | 'Pending' | 'Replacement requested';

export interface DbShiftView {
  id: string;
  festId: string;
  day: number;
  role: string;
  venueId: string | null;
  venueLabel: string;
  timeRange: string;
  hours: number;
  requiredCount: number;
  assignedCount: number;
  teamLeadId: string;
  teamLeadName: string;
  assignedVolunteers: Array<{ id: string; name: string; status: AssignmentStatus }>;
  replacementRequests: Array<{ id: string; name: string; reason: string | null }>;
}

export interface VolunteerPortalShift {
  assignmentId: string;
  shiftId: string;
  day: number;
  role: string;
  venueId: string | null;
  venue: string;
  timeRange: string;
  hours: number;
  status: AssignmentStatus;
  cannotAttendReason: string | null;
  teamLead: string;
  teamLeadRole: string;
  teamLeadPhone: string;
}

export interface VolunteerPortalPayload {
  fest: {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
  };
  volunteer: {
    id: string;
    name: string;
    year: string | null;
  };
  venues: Array<{
    id: string;
    name: string;
    type: 'Indoor' | 'Outdoor';
    x: number;
    y: number;
    w: number;
    h: number;
  }>;
  shifts: VolunteerPortalShift[];
}

function mapConstraintError(err: unknown): never {
  if (err instanceof HttpError) throw err;
  if (err instanceof Error) {
    if (err.message.includes('VOLUNTEER_HOURS_EXCEEDED')) {
      throw new HttpError(
        409,
        'Exceeds 6 hrs max rule: volunteer cannot work more than 6 hours per day.',
        'VOLUNTEER_HOURS_EXCEEDED'
      );
    }
    if (err.message.includes('SHIFT_FULL')) {
      throw new HttpError(409, 'This shift is already full.', 'SHIFT_FULL');
    }
    if (err.message.includes('UNIQUE constraint failed')) {
      throw new HttpError(409, 'Volunteer is already assigned to this shift.', 'DUPLICATE_ASSIGNMENT');
    }
  }
  throw err;
}

export function listOrganiserVolunteerData(
  db: DatabaseSync,
  userId: string,
  festId: string,
  day?: number
) {
  requireOrganiser(db, userId, festId);

  const shiftsRaw = (
    day !== undefined
      ? db
          .prepare(
            `SELECT s.*, tl.name AS team_lead_name
             FROM shifts s
             JOIN team_leads tl ON tl.id = s.team_lead_id
             WHERE s.fest_id = ? AND s.day = ?
             ORDER BY s.day ASC, s.id ASC`
          )
          .all(festId, day)
      : db
          .prepare(
            `SELECT s.*, tl.name AS team_lead_name
             FROM shifts s
             JOIN team_leads tl ON tl.id = s.team_lead_id
             WHERE s.fest_id = ?
             ORDER BY s.day ASC, s.id ASC`
          )
          .all(festId)
  ) as Array<{
    id: string;
    fest_id: string;
    day: number;
    role: string;
    venue_id: string | null;
    venue_label: string;
    time_range: string;
    hours: number;
    required_count: number;
    team_lead_id: string;
    team_lead_name: string;
  }>;

  const assignmentsRaw = db
    .prepare(
      `SELECT sa.shift_id, sa.volunteer_id, sa.status, sa.cannot_attend_reason, v.name
       FROM shift_assignments sa
       JOIN volunteers v ON v.id = sa.volunteer_id
       WHERE sa.fest_id = ?`
    )
    .all(festId) as Array<{
    shift_id: string;
    volunteer_id: string;
    status: AssignmentStatus;
    cannot_attend_reason: string | null;
    name: string;
  }>;

  const assignmentsByShift = new Map<
    string,
    Array<{ id: string; name: string; status: AssignmentStatus }>
  >();
  const replacementsByShift = new Map<
    string,
    Array<{ id: string; name: string; reason: string | null }>
  >();
  for (const a of assignmentsRaw) {
    if (a.status === 'Replacement requested') {
      const reps = replacementsByShift.get(a.shift_id) ?? [];
      reps.push({ id: a.volunteer_id, name: a.name, reason: a.cannot_attend_reason });
      replacementsByShift.set(a.shift_id, reps);
    } else {
      const arr = assignmentsByShift.get(a.shift_id) ?? [];
      arr.push({ id: a.volunteer_id, name: a.name, status: a.status });
      assignmentsByShift.set(a.shift_id, arr);
    }
  }

  const shifts: DbShiftView[] = shiftsRaw.map((s) => {
    const list = assignmentsByShift.get(s.id) ?? [];
    const reps = replacementsByShift.get(s.id) ?? [];
    return {
      id: s.id,
      festId: s.fest_id,
      day: s.day,
      role: s.role,
      venueId: s.venue_id,
      venueLabel: s.venue_label,
      timeRange: s.time_range,
      hours: s.hours,
      requiredCount: s.required_count,
      assignedCount: list.length,
      teamLeadId: s.team_lead_id,
      teamLeadName: s.team_lead_name,
      assignedVolunteers: list,
      replacementRequests: reps,
    };
  });

  const teamLeads = db
    .prepare('SELECT id, name, area, phone FROM team_leads WHERE fest_id = ? ORDER BY id ASC')
    .all(festId) as Array<{ id: string; name: string; area: string; phone: string }>;

  const volunteers = db
    .prepare(
      `SELECT v.id, v.user_id, v.name, v.email, v.phone, v.year, v.preferred_role, v.is_spare,
              COALESCE(SUM(CASE WHEN sa.status IN ('Confirmed', 'Pending') AND s.day = ? THEN s.hours ELSE 0 END), 0) AS hours_on_day
       FROM volunteers v
       LEFT JOIN shift_assignments sa ON sa.volunteer_id = v.id
       LEFT JOIN shifts s ON s.id = sa.shift_id
       WHERE v.fest_id = ?
       GROUP BY v.id
       ORDER BY v.is_spare DESC, v.name ASC`
    )
    .all(day ?? 1, festId) as Array<{
    id: string;
    user_id: string | null;
    name: string;
    email: string | null;
    phone: string | null;
    year: string | null;
    preferred_role: string | null;
    is_spare: number;
    hours_on_day: number;
  }>;

  return {
    shifts,
    teamLeads,
    volunteers: volunteers.map((v) => ({
      id: v.id,
      userId: v.user_id,
      name: v.name,
      email: v.email,
      phone: v.phone,
      year: v.year,
      preferredRole: v.preferred_role,
      isSpare: v.is_spare === 1,
      hoursUsed: v.hours_on_day,
    })),
  };
}

export function assignVolunteerToShift(
  db: DatabaseSync,
  userId: string,
  festId: string,
  volunteerId: string,
  shiftId: string
): { assignmentId: string } {
  requireOrganiser(db, userId, festId);
  const assignmentId = `assign-${crypto.randomUUID()}`;

  try {
    return withImmediateTransaction(db, () => {
      const shift = db
        .prepare('SELECT id, day, hours, required_count FROM shifts WHERE id = ? AND fest_id = ?')
        .get(shiftId, festId) as
        | { id: string; day: number; hours: number; required_count: number }
        | undefined;
      if (!shift) {
        throw new HttpError(404, 'Shift not found.', 'NOT_FOUND');
      }

      const volunteer = db
        .prepare('SELECT id FROM volunteers WHERE id = ? AND fest_id = ?')
        .get(volunteerId, festId) as { id: string } | undefined;
      if (!volunteer) {
        throw new HttpError(404, 'Volunteer not found.', 'NOT_FOUND');
      }

      const existing = db
        .prepare('SELECT id, status FROM shift_assignments WHERE shift_id = ? AND volunteer_id = ?')
        .get(shiftId, volunteerId) as { id: string; status: AssignmentStatus } | undefined;

      if (existing) {
        if (existing.status === 'Replacement requested') {
          db.prepare(
            `UPDATE shift_assignments
             SET status = 'Confirmed', cannot_attend_reason = NULL
             WHERE id = ?`
          ).run(existing.id);
          return { assignmentId: existing.id };
        }
        throw new HttpError(409, 'Volunteer is already assigned to this shift.', 'DUPLICATE_ASSIGNMENT');
      }

      db.prepare(
        `INSERT INTO shift_assignments (id, fest_id, shift_id, volunteer_id, status)
         VALUES (?, ?, ?, ?, 'Confirmed')`
      ).run(assignmentId, festId, shiftId, volunteerId);

      return { assignmentId };
    });
  } catch (err) {
    mapConstraintError(err);
  }
}

export function unassignVolunteerFromShift(
  db: DatabaseSync,
  userId: string,
  festId: string,
  shiftId: string,
  volunteerId: string
): void {
  requireOrganiser(db, userId, festId);
  withImmediateTransaction(db, () => {
    const info = db
      .prepare('DELETE FROM shift_assignments WHERE fest_id = ? AND shift_id = ? AND volunteer_id = ?')
      .run(festId, shiftId, volunteerId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Shift assignment not found.', 'NOT_FOUND');
    }
  });
}

export function getVolunteerPortalData(
  db: DatabaseSync,
  userId: string,
  festId: string
): VolunteerPortalPayload {
  const volunteer = requireVolunteerRecord(db, userId, festId);

  const fest = db
    .prepare('SELECT id, name, start_date, end_date FROM fests WHERE id = ?')
    .get(festId) as { id: string; name: string; start_date: string; end_date: string };

  const volRow = db
    .prepare('SELECT id, name, year FROM volunteers WHERE id = ? AND fest_id = ?')
    .get(volunteer.id, festId) as { id: string; name: string; year: string | null };

  // Layout-only campus venues (excludes problem notes, power/ops details)
  const venues = db
    .prepare(
      `SELECT id, name, type, x, y, w, h
       FROM venues
       WHERE fest_id = ?
       ORDER BY sort_order ASC, name ASC`
    )
    .all(festId) as Array<{
    id: string;
    name: string;
    type: 'Indoor' | 'Outdoor';
    x: number;
    y: number;
    w: number;
    h: number;
  }>;

  // Strictly only shifts assigned to THIS volunteer + the team lead for those shifts
  const shifts = db
    .prepare(
      `SELECT sa.id AS assignment_id, sa.status, sa.cannot_attend_reason,
              s.id AS shift_id, s.day, s.role, s.venue_id, s.venue_label, s.time_range, s.hours,
              tl.name AS team_lead_name, tl.area AS team_lead_area, tl.phone AS team_lead_phone
       FROM shift_assignments sa
       JOIN shifts s ON s.id = sa.shift_id
       JOIN team_leads tl ON tl.id = s.team_lead_id
       WHERE sa.fest_id = ? AND sa.volunteer_id = ?
       ORDER BY s.day ASC, s.id ASC`
    )
    .all(festId, volunteer.id) as Array<{
    assignment_id: string;
    status: AssignmentStatus;
    cannot_attend_reason: string | null;
    shift_id: string;
    day: number;
    role: string;
    venue_id: string | null;
    venue_label: string;
    time_range: string;
    hours: number;
    team_lead_name: string;
    team_lead_area: string;
    team_lead_phone: string;
  }>;

  return {
    fest: {
      id: fest.id,
      name: fest.name,
      startDate: fest.start_date,
      endDate: fest.end_date,
    },
    volunteer: {
      id: volRow.id,
      name: volRow.name,
      year: volRow.year,
    },
    venues,
    shifts: shifts.map((s) => ({
      assignmentId: s.assignment_id,
      shiftId: s.shift_id,
      day: s.day,
      role: s.role,
      venueId: s.venue_id,
      venue: s.venue_label,
      timeRange: s.time_range,
      hours: s.hours,
      status: s.status,
      cannotAttendReason: s.cannot_attend_reason,
      teamLead: s.team_lead_name,
      teamLeadRole: s.team_lead_area,
      teamLeadPhone: s.team_lead_phone,
    })),
  };
}

export function markVolunteerCannotAttend(
  db: DatabaseSync,
  userId: string,
  festId: string,
  assignmentId: string,
  reason: string
): void {
  const volunteer = requireVolunteerRecord(db, userId, festId);
  if (!reason.trim()) {
    throw new HttpError(400, 'Select a reason before requesting replacement.', 'VALIDATION_ERROR');
  }

  withImmediateTransaction(db, () => {
    const owned = db
      .prepare('SELECT id FROM shift_assignments WHERE id = ? AND fest_id = ? AND volunteer_id = ?')
      .get(assignmentId, festId, volunteer.id) as { id: string } | undefined;
    if (!owned) {
      throw new HttpError(403, 'You can only update your own shifts.', 'FORBIDDEN');
    }

    db.prepare(
      `UPDATE shift_assignments
       SET status = 'Replacement requested', cannot_attend_reason = ?
       WHERE id = ?`
    ).run(reason.trim(), assignmentId);
  });
}

export function reinstateVolunteerAssignment(
  db: DatabaseSync,
  userId: string,
  festId: string,
  assignmentId: string
): void {
  const volunteer = requireVolunteerRecord(db, userId, festId);

  try {
    withImmediateTransaction(db, () => {
      const owned = db
        .prepare('SELECT id FROM shift_assignments WHERE id = ? AND fest_id = ? AND volunteer_id = ?')
        .get(assignmentId, festId, volunteer.id) as { id: string } | undefined;
      if (!owned) {
        throw new HttpError(403, 'You can only update your own shifts.', 'FORBIDDEN');
      }

      db.prepare(
        `UPDATE shift_assignments
         SET status = 'Confirmed', cannot_attend_reason = NULL
         WHERE id = ?`
      ).run(assignmentId);
    });
  } catch (err) {
    mapConstraintError(err);
  }
}

export function createShift(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: {
    day: number;
    role: string;
    venueId?: string | null;
    venueLabel: string;
    timeRange: string;
    hours: number;
    requiredCount: number;
    teamLeadId: string;
  }
) {
  requireOrganiser(db, userId, festId);

  if (!input.role.trim() || !input.venueLabel.trim() || !input.timeRange.trim()) {
    throw new HttpError(400, 'Role, venue, and time range are required.', 'VALIDATION_ERROR');
  }
  if (!Number.isInteger(input.day) || input.day < 1) {
    throw new HttpError(400, 'Day must be a positive integer.', 'VALIDATION_ERROR');
  }
  if (!Number.isInteger(input.hours) || input.hours < 1 || input.hours > 6) {
    throw new HttpError(400, 'Shift hours must be an integer between 1 and 6.', 'VALIDATION_ERROR');
  }
  if (!Number.isInteger(input.requiredCount) || input.requiredCount < 1) {
    throw new HttpError(400, 'Required volunteer count must be at least 1.', 'VALIDATION_ERROR');
  }

  const shiftId = `sh-${crypto.randomUUID()}`;
  withImmediateTransaction(db, () => {
    const lead = queryOne<{ id: string }>(
      db.prepare('SELECT id FROM team_leads WHERE id = ? AND fest_id = ?'),
      input.teamLeadId,
      festId
    );
    if (!lead) {
      throw new HttpError(404, 'Team lead not found in this fest.', 'NOT_FOUND');
    }

    if (input.venueId) {
      const venue = queryOne<{ id: string }>(
        db.prepare('SELECT id FROM venues WHERE id = ? AND fest_id = ?'),
        input.venueId,
        festId
      );
      if (!venue) {
        throw new HttpError(404, 'Venue not found in this fest.', 'NOT_FOUND');
      }
    }

    db.prepare(
      `INSERT INTO shifts (id, fest_id, day, role, venue_id, venue_label, time_range, hours, required_count, team_lead_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      shiftId,
      festId,
      input.day,
      input.role.trim(),
      input.venueId ?? null,
      input.venueLabel.trim(),
      input.timeRange.trim(),
      input.hours,
      input.requiredCount,
      input.teamLeadId
    );
  });

  return listOrganiserVolunteerData(db, userId, festId, input.day);
}

export function linkVolunteerAccount(
  db: DatabaseSync,
  userId: string,
  festId: string,
  volunteerId: string,
  input: { email: string; password?: string }
) {
  requireOrganiser(db, userId, festId);
  const normalizedEmail = input.email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    throw new HttpError(400, 'Enter a valid email address.', 'VALIDATION_ERROR');
  }

  return withImmediateTransaction(db, () => {
    const vol = queryOne<{ id: string; name: string; user_id: string | null }>(
      db.prepare('SELECT id, name, user_id FROM volunteers WHERE id = ? AND fest_id = ?'),
      volunteerId,
      festId
    );
    if (!vol) {
      throw new HttpError(404, 'Volunteer not found.', 'NOT_FOUND');
    }

    let targetUser = queryOne<{ id: string }>(
      db.prepare('SELECT id FROM users WHERE email = ?'),
      normalizedEmail
    );

    if (!targetUser) {
      const pwd = input.password?.trim() || 'Volunteer2027!';
      if (pwd.length < 8) {
        throw new HttpError(400, 'Password must be at least 8 characters.', 'VALIDATION_ERROR');
      }
      const newUserId = `user-${crypto.randomUUID()}`;
      db.prepare('INSERT INTO users (id, email, full_name, password_hash) VALUES (?, ?, ?, ?)').run(
        newUserId,
        normalizedEmail,
        vol.name,
        hashPassword(pwd)
      );
      targetUser = { id: newUserId };
    }

    const existingMember = queryOne<{ id: string; role: string }>(
      db.prepare('SELECT id, role FROM fest_members WHERE fest_id = ? AND user_id = ?'),
      festId,
      targetUser.id
    );
    if (!existingMember) {
      db.prepare('INSERT INTO fest_members (id, fest_id, user_id, role) VALUES (?, ?, ?, ?)').run(
        `fm-${crypto.randomUUID()}`,
        festId,
        targetUser.id,
        'volunteer'
      );
    }

    const alreadyLinked = queryOne<{ id: string }>(
      db.prepare('SELECT id FROM volunteers WHERE fest_id = ? AND user_id = ? AND id <> ?'),
      festId,
      targetUser.id,
      volunteerId
    );
    if (alreadyLinked) {
      throw new HttpError(409, 'This account is already linked to another volunteer in this fest.', 'ACCOUNT_ALREADY_LINKED');
    }

    db.prepare('UPDATE volunteers SET user_id = ?, email = ? WHERE id = ?').run(
      targetUser.id,
      normalizedEmail,
      volunteerId
    );

    const rows = queryAll<{ id: string; user_id: string | null; email: string | null }>(
      db.prepare('SELECT id, user_id, email FROM volunteers WHERE id = ?'),
      volunteerId
    );
    return rows[0];
  });
}

export function createVolunteer(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: {
    name: string;
    year?: string;
    preferredRole?: string;
    phone?: string;
    isSpare?: boolean;
  }
) {
  requireOrganiser(db, userId, festId);
  if (!input.name.trim()) {
    throw new HttpError(400, 'Volunteer name is required.', 'VALIDATION_ERROR');
  }
  const volId = `vol-${crypto.randomUUID()}`;
  withImmediateTransaction(db, () => {
    db.prepare(
      `INSERT INTO volunteers (id, fest_id, name, phone, year, preferred_role, is_spare)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      volId,
      festId,
      input.name.trim(),
      input.phone?.trim() || null,
      input.year?.trim() || '2nd year',
      input.preferredRole?.trim() || 'General',
      input.isSpare === false ? 0 : 1
    );
  });
  return queryOne<{
    id: string;
    name: string;
    year: string | null;
    preferred_role: string | null;
    is_spare: number;
  }>(db.prepare('SELECT id, name, year, preferred_role, is_spare FROM volunteers WHERE id = ?'), volId);
}

export function createTeamLead(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: { name: string; area: string; phone: string }
) {
  requireOrganiser(db, userId, festId);
  if (!input.name.trim() || !input.area.trim() || !input.phone.trim()) {
    throw new HttpError(400, 'Team lead name, area, and phone are required.', 'VALIDATION_ERROR');
  }
  const leadId = `tl-${crypto.randomUUID()}`;
  withImmediateTransaction(db, () => {
    db.prepare('INSERT INTO team_leads (id, fest_id, name, area, phone) VALUES (?, ?, ?, ?, ?)').run(
      leadId,
      festId,
      input.name.trim(),
      input.area.trim(),
      input.phone.trim()
    );
  });
  return queryOne<{ id: string; name: string; area: string; phone: string }>(
    db.prepare('SELECT id, name, area, phone FROM team_leads WHERE id = ?'),
    leadId
  );
}

export type IncidentCategory = 'Power issue' | 'Crowd queue' | 'Medical help' | 'Missing gear';

export function listIncidents(db: DatabaseSync, userId: string, festId: string) {
  requireOrganiser(db, userId, festId);
  return queryAll<{
    id: string;
    reporter: string;
    venue: string;
    category: IncidentCategory;
    note: string;
    reported_at: string;
    status: 'Open' | 'Resolved';
  }>(
    db.prepare(
      'SELECT id, reporter, venue, category, note, reported_at, status FROM incidents WHERE fest_id = ? ORDER BY created_at DESC, id DESC'
    ),
    festId
  ).map((i) => ({
    id: i.id,
    reporter: i.reporter,
    venue: i.venue,
    category: i.category,
    note: i.note,
    reportedAt: i.reported_at,
    status: i.status,
  }));
}

export function reportIncident(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: { venue: string; category: IncidentCategory; note: string; reporter?: string }
) {
  const membership = requireFestMember(db, userId, festId);
  const allowed: IncidentCategory[] = ['Power issue', 'Crowd queue', 'Medical help', 'Missing gear'];
  if (!allowed.includes(input.category)) {
    throw new HttpError(400, 'Invalid incident category.', 'VALIDATION_ERROR');
  }
  if (!input.venue.trim() || !input.note.trim()) {
    throw new HttpError(400, 'Location and note are required.', 'VALIDATION_ERROR');
  }

  let reporterName = input.reporter?.trim() || 'Team member';
  if (membership.role === 'volunteer') {
    const vol = requireVolunteerRecord(db, userId, festId);
    reporterName = vol.name;
  }

  const incidentId = `inc-${crypto.randomUUID()}`;
  const reportedAt = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  withImmediateTransaction(db, () => {
    db.prepare(
      `INSERT INTO incidents (id, fest_id, reported_by_user_id, reporter, venue, category, note, reported_at, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Open')`
    ).run(
      incidentId,
      festId,
      userId,
      reporterName,
      input.venue.trim(),
      input.category,
      input.note.trim(),
      reportedAt
    );
  });

  return {
    id: incidentId,
    reporter: reporterName,
    venue: input.venue.trim(),
    category: input.category,
    note: input.note.trim(),
    reportedAt,
    status: 'Open' as const,
  };
}

export function resolveIncident(
  db: DatabaseSync,
  userId: string,
  festId: string,
  incidentId: string
) {
  requireOrganiser(db, userId, festId);
  withImmediateTransaction(db, () => {
    const info = db
      .prepare("UPDATE incidents SET status = 'Resolved' WHERE id = ? AND fest_id = ?")
      .run(incidentId, festId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Incident not found.', 'NOT_FOUND');
    }
  });
  return listIncidents(db, userId, festId);
}

