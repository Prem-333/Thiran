import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { HttpError, requireOrganiser } from '../auth/access.ts';
import { queryAll, queryOne, withImmediateTransaction } from '../db/database.ts';

export interface DbScheduleSlot {
  id: string;
  festId: string;
  venueId: string;
  day: number;
  title: string;
  kind: 'event' | 'setup';
  startHour: number;
  endHour: number;
  clash: boolean;
  clashReason: string | null;
}

interface RawSlotRow {
  id: string;
  fest_id: string;
  venue_id: string;
  day: number;
  title: string;
  kind: 'event' | 'setup';
  start_hour: number;
  end_hour: number;
  clash: number;
  clash_reason: string | null;
}

function formatHour(h: number): string {
  if (h === 12) return '12:00 PM';
  if (h === 24 || h === 0) return '12:00 AM';
  if (h > 12) return `${h - 12}:00 PM`;
  return `${h}:00 AM`;
}

function mapSlot(row: RawSlotRow): DbScheduleSlot {
  return {
    id: row.id,
    festId: row.fest_id,
    venueId: row.venue_id,
    day: row.day,
    title: row.title,
    kind: row.kind,
    startHour: row.start_hour,
    endHour: row.end_hour,
    clash: row.clash === 1,
    clashReason: row.clash_reason,
  };
}

function enrichClashReasonsForDay(db: DatabaseSync, festId: string, day: number): void {
  const slots = db
    .prepare(
      `SELECT s.id, s.venue_id, s.title, s.kind, s.start_hour, s.end_hour, s.clash, s.created_at,
              v.name AS venue_name
       FROM schedule_slots s
       JOIN venues v ON v.id = s.venue_id
       WHERE s.fest_id = ? AND s.day = ?
       ORDER BY s.venue_id ASC,
                (CASE WHEN s.kind = 'event' THEN 0 ELSE 1 END) ASC,
                s.start_hour ASC,
                s.end_hour ASC,
                s.created_at ASC,
                s.id ASC`
    )
    .all(festId, day) as Array<{
    id: string;
    venue_id: string;
    title: string;
    kind: 'event' | 'setup';
    start_hour: number;
    end_hour: number;
    clash: number;
    venue_name: string;
  }>;

  const updateStmt = db.prepare(
    'UPDATE schedule_slots SET clash = ?, clash_reason = ? WHERE id = ?'
  );

  const byVenue = new Map<string, typeof slots>();
  for (const s of slots) {
    const arr = byVenue.get(s.venue_id) ?? [];
    arr.push(s);
    byVenue.set(s.venue_id, arr);
  }

  for (const venueSlots of byVenue.values()) {
    for (let i = 0; i < venueSlots.length; i += 1) {
      const current = venueSlots[i];
      const conflicting = venueSlots
        .slice(0, i)
        .find((prior) => prior.start_hour < current.end_hour && prior.end_hour > current.start_hour);

      if (conflicting) {
        const reason = `${conflicting.title} (${formatHour(conflicting.start_hour)} – ${formatHour(
          conflicting.end_hour
        )}) overlaps with ${current.title} (${formatHour(current.start_hour)} – ${formatHour(
          current.end_hour
        )}) at ${current.venue_name}.`;
        updateStmt.run(1, reason, current.id);
      } else {
        updateStmt.run(0, null, current.id);
      }
    }
  }
}

export function listScheduleSlots(
  db: DatabaseSync,
  userId: string,
  festId: string,
  day?: number
): DbScheduleSlot[] {
  requireOrganiser(db, userId, festId);
  const rows =
    day !== undefined
      ? queryAll<RawSlotRow>(
          db.prepare(
            `SELECT id, fest_id, venue_id, day, title, kind, start_hour, end_hour, clash, clash_reason
             FROM schedule_slots
             WHERE fest_id = ? AND day = ?
             ORDER BY start_hour ASC, kind ASC, id ASC`
          ),
          festId,
          day
        )
      : queryAll<RawSlotRow>(
          db.prepare(
            `SELECT id, fest_id, venue_id, day, title, kind, start_hour, end_hour, clash, clash_reason
             FROM schedule_slots
             WHERE fest_id = ?
             ORDER BY day ASC, start_hour ASC, kind ASC, id ASC`
          ),
          festId
        );

  return rows.map(mapSlot);
}

export function createScheduleSlot(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: {
    venueId: string;
    day: number;
    title: string;
    kind: 'event' | 'setup';
    startHour: number;
    endHour: number;
  }
): { slot: DbScheduleSlot; allDaySlots: DbScheduleSlot[] } {
  requireOrganiser(db, userId, festId);
  if (!input.title.trim()) {
    throw new HttpError(400, 'Slot title is required.', 'VALIDATION_ERROR');
  }
  if (input.kind !== 'event' && input.kind !== 'setup') {
    throw new HttpError(400, 'Kind must be event or setup.', 'VALIDATION_ERROR');
  }
  if (!Number.isInteger(input.day) || input.day < 1) {
    throw new HttpError(400, 'Day must be a positive integer.', 'VALIDATION_ERROR');
  }
  if (
    !Number.isInteger(input.startHour) ||
    !Number.isInteger(input.endHour) ||
    input.startHour < 0 ||
    input.startHour >= 24 ||
    input.endHour <= input.startHour ||
    input.endHour > 24
  ) {
    throw new HttpError(400, 'Hours must be integers between 0 and 24 with endHour > startHour.', 'VALIDATION_ERROR');
  }

  const slotId = `slot-${crypto.randomUUID()}`;
  return withImmediateTransaction(db, () => {
    const venue = db
      .prepare('SELECT id FROM venues WHERE id = ? AND fest_id = ?')
      .get(input.venueId, festId) as { id: string } | undefined;
    if (!venue) {
      throw new HttpError(404, 'Venue not found in this fest.', 'NOT_FOUND');
    }

    db.prepare(
      `INSERT INTO schedule_slots (id, fest_id, venue_id, day, title, kind, start_hour, end_hour)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      slotId,
      festId,
      input.venueId,
      input.day,
      input.title.trim(),
      input.kind,
      input.startHour,
      input.endHour
    );

    enrichClashReasonsForDay(db, festId, input.day);

    const created = queryOne<RawSlotRow>(
      db.prepare(
        `SELECT id, fest_id, venue_id, day, title, kind, start_hour, end_hour, clash, clash_reason
         FROM schedule_slots WHERE id = ?`
      ),
      slotId
    )!;

    const allDay = queryAll<RawSlotRow>(
      db.prepare(
        `SELECT id, fest_id, venue_id, day, title, kind, start_hour, end_hour, clash, clash_reason
         FROM schedule_slots WHERE fest_id = ? AND day = ? ORDER BY start_hour ASC, kind ASC, id ASC`
      ),
      festId,
      input.day
    );

    return {
      slot: mapSlot(created),
      allDaySlots: allDay.map(mapSlot),
    };
  });
}

export function resolveScheduleSlot(
  db: DatabaseSync,
  userId: string,
  festId: string,
  slotId: string,
  resolution: {
    venueId?: string;
    day?: number;
    startHour: number;
    endHour: number;
    title?: string;
  }
): { slot: DbScheduleSlot; allDaySlots: DbScheduleSlot[] } {
  requireOrganiser(db, userId, festId);
  if (resolution.day !== undefined && (!Number.isInteger(resolution.day) || resolution.day < 1)) {
    throw new HttpError(400, 'Day must be a positive integer.', 'VALIDATION_ERROR');
  }
  if (
    !Number.isInteger(resolution.startHour) ||
    !Number.isInteger(resolution.endHour) ||
    resolution.startHour < 0 ||
    resolution.startHour >= 24 ||
    resolution.endHour <= resolution.startHour ||
    resolution.endHour > 24
  ) {
    throw new HttpError(400, 'Hours must be integers between 0 and 24 with endHour > startHour.', 'VALIDATION_ERROR');
  }

  return withImmediateTransaction(db, () => {
    const existing = queryOne<RawSlotRow>(
      db.prepare(
        `SELECT id, fest_id, venue_id, day, title, kind, start_hour, end_hour, clash, clash_reason
         FROM schedule_slots WHERE id = ? AND fest_id = ?`
      ),
      slotId,
      festId
    );

    if (!existing) {
      throw new HttpError(404, 'Schedule slot not found.', 'NOT_FOUND');
    }

    const nextVenueId = resolution.venueId ?? existing.venue_id;
    const nextDay = resolution.day ?? existing.day;
    const nextTitle = resolution.title ?? existing.title.replace(/^Clash:\s*/i, 'Setup: ');

    const venue = db
      .prepare('SELECT id FROM venues WHERE id = ? AND fest_id = ?')
      .get(nextVenueId, festId) as { id: string } | undefined;
    if (!venue) {
      throw new HttpError(404, 'Target venue not found in this fest.', 'NOT_FOUND');
    }

    db.prepare(
      `UPDATE schedule_slots
       SET venue_id = ?, day = ?, title = ?, start_hour = ?, end_hour = ?
       WHERE id = ? AND fest_id = ?`
    ).run(nextVenueId, nextDay, nextTitle, resolution.startHour, resolution.endHour, slotId, festId);

    enrichClashReasonsForDay(db, festId, existing.day);
    if (nextDay !== existing.day) {
      enrichClashReasonsForDay(db, festId, nextDay);
    }

    const updated = queryOne<RawSlotRow>(
      db.prepare(
        `SELECT id, fest_id, venue_id, day, title, kind, start_hour, end_hour, clash, clash_reason
         FROM schedule_slots WHERE id = ?`
      ),
      slotId
    )!;

    const allDay = queryAll<RawSlotRow>(
      db.prepare(
        `SELECT id, fest_id, venue_id, day, title, kind, start_hour, end_hour, clash, clash_reason
         FROM schedule_slots WHERE fest_id = ? AND day = ? ORDER BY start_hour ASC, kind ASC, id ASC`
      ),
      festId,
      nextDay
    );

    return {
      slot: mapSlot(updated),
      allDaySlots: allDay.map(mapSlot),
    };
  });
}

export function deleteScheduleSlot(
  db: DatabaseSync,
  userId: string,
  festId: string,
  slotId: string
): DbScheduleSlot[] {
  requireOrganiser(db, userId, festId);

  return withImmediateTransaction(db, () => {
    const existing = db
      .prepare('SELECT id, day FROM schedule_slots WHERE id = ? AND fest_id = ?')
      .get(slotId, festId) as { id: string; day: number } | undefined;
    if (!existing) {
      throw new HttpError(404, 'Schedule slot not found.', 'NOT_FOUND');
    }

    db.prepare('DELETE FROM schedule_slots WHERE id = ? AND fest_id = ?').run(slotId, festId);
    enrichClashReasonsForDay(db, festId, existing.day);

    const remaining = queryAll<RawSlotRow>(
      db.prepare(
        `SELECT id, fest_id, venue_id, day, title, kind, start_hour, end_hour, clash, clash_reason
         FROM schedule_slots WHERE fest_id = ? AND day = ? ORDER BY start_hour ASC, kind ASC, id ASC`
      ),
      festId,
      existing.day
    );

    return remaining.map(mapSlot);
  });
}
