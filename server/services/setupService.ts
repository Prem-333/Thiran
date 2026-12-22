import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { HttpError, requireOrganiser } from '../auth/access.ts';
import { queryAll, queryOne, withImmediateTransaction } from '../db/database.ts';

export interface DbVenue {
  id: string;
  festId: string;
  slug: string | null;
  name: string;
  type: 'Indoor' | 'Outdoor';
  capacity: number;
  exits: number;
  exitsDetail: string | null;
  powerPoints: number;
  powerPointsDetail: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  status: 'Ready' | 'Setup' | 'Problem';
  problemNote: string | null;
  teamLeadName: string | null;
  teamLeadPhone: string | null;
}

interface RawVenueRow {
  id: string;
  fest_id: string;
  slug: string | null;
  name: string;
  type: 'Indoor' | 'Outdoor';
  capacity: number;
  exits: number;
  exits_detail: string | null;
  power_points: number;
  power_points_detail: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  status: 'Ready' | 'Setup' | 'Problem';
  problem_note: string | null;
  team_lead_name: string | null;
  team_lead_phone: string | null;
}

function mapVenue(v: RawVenueRow): DbVenue {
  return {
    id: v.id,
    festId: v.fest_id,
    slug: v.slug,
    name: v.name,
    type: v.type,
    capacity: v.capacity,
    exits: v.exits,
    exitsDetail: v.exits_detail,
    powerPoints: v.power_points,
    powerPointsDetail: v.power_points_detail,
    x: v.x,
    y: v.y,
    w: v.w,
    h: v.h,
    status: v.status,
    problemNote: v.problem_note,
    teamLeadName: v.team_lead_name,
    teamLeadPhone: v.team_lead_phone,
  };
}

export function getFestSetupBundle(db: DatabaseSync, userId: string, festId: string) {
  requireOrganiser(db, userId, festId);

  const fest = queryOne<{
    id: string;
    name: string;
    type: string;
    start_date: string;
    end_date: string;
    expected_crowd: number;
    blueprint_file_name: string | null;
    blueprint_storage_key: string | null;
    setup_draft_saved_at: string | null;
    active_plan: 'save' | 'balanced' | 'big';
    total_budget: number;
    backup_reserve_target: number;
  }>(
    db.prepare(
      `SELECT f.id, f.name, f.type, f.start_date, f.end_date, f.expected_crowd,
              f.blueprint_file_name, f.blueprint_storage_key, f.setup_draft_saved_at,
              f.active_plan, bs.total_budget, bs.backup_reserve_target
       FROM fests f
       JOIN fest_budget_settings bs ON bs.fest_id = f.id
       WHERE f.id = ?`
    ),
    festId
  );

  if (!fest) {
    throw new HttpError(404, 'Fest not found.', 'NOT_FOUND');
  }

  const priorities = queryAll<{
    id: string;
    slug: string;
    label: string;
    description: string;
    rank: number;
  }>(
    db.prepare(
      'SELECT id, slug, label, description, rank FROM fest_priorities WHERE fest_id = ? ORDER BY rank ASC'
    ),
    festId
  );

  const venues = listVenues(db, userId, festId);
  const minReserve = Math.round(fest.total_budget * 0.1);

  return {
    festDetails: {
      id: fest.id,
      name: fest.name,
      type: fest.type,
      startDate: fest.start_date,
      endDate: fest.end_date,
      expectedCrowd: fest.expected_crowd,
      totalBudget: fest.total_budget,
      backupReserveTarget: fest.backup_reserve_target,
      reserveBelowFloor: fest.backup_reserve_target < minReserve,
      minReserve,
    },
    setupDraftSavedAt: fest.setup_draft_saved_at,
    blueprintFileName: fest.blueprint_file_name,
    hasBlueprintFile: Boolean(fest.blueprint_storage_key),
    activePlan: fest.active_plan,
    priorities,
    venues,
  };
}

export function createFest(
  db: DatabaseSync,
  userId: string,
  input: {
    name: string;
    type: string;
    startDate: string;
    endDate: string;
    expectedCrowd: number;
    totalBudget: number;
    backupReserveTarget: number;
  }
) {
  if (!input.name.trim()) {
    throw new HttpError(400, 'Fest name is required.', 'VALIDATION_ERROR');
  }
  if (!input.startDate || !input.endDate || input.endDate < input.startDate) {
    throw new HttpError(400, 'End date must be on or after start date.', 'VALIDATION_ERROR');
  }
  if (input.expectedCrowd <= 0 || input.totalBudget <= 0 || input.backupReserveTarget < 0) {
    throw new HttpError(400, 'Crowd and budget values must be positive.', 'VALIDATION_ERROR');
  }

  const festId = `fest-${crypto.randomUUID()}`;
  const savedAt = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  withImmediateTransaction(db, () => {
    db.prepare(
      `INSERT INTO fests (id, name, type, start_date, end_date, expected_crowd, setup_draft_saved_at, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      festId,
      input.name.trim(),
      input.type.trim() || 'Cultural and tech fest',
      input.startDate,
      input.endDate,
      Math.round(input.expectedCrowd),
      savedAt,
      userId
    );

    db.prepare(
      'INSERT INTO fest_budget_settings (fest_id, total_budget, backup_reserve_target) VALUES (?, ?, ?)'
    ).run(festId, Math.round(input.totalBudget), Math.round(input.backupReserveTarget));

    db.prepare('INSERT INTO fest_members (id, fest_id, user_id, role) VALUES (?, ?, ?, ?)').run(
      `fm-${crypto.randomUUID()}`,
      festId,
      userId,
      'organiser'
    );

    const insertPlan = db.prepare(
      'INSERT INTO budget_plans (id, fest_id, tier, name) VALUES (?, ?, ?, ?)'
    );
    insertPlan.run(`plan-${crypto.randomUUID()}`, festId, 'save', 'Save Money');
    insertPlan.run(`plan-${crypto.randomUUID()}`, festId, 'balanced', 'Balanced');
    insertPlan.run(`plan-${crypto.randomUUID()}`, festId, 'big', 'Big Show');

    const insertPriority = db.prepare(
      'INSERT INTO fest_priorities (id, fest_id, slug, label, description, rank) VALUES (?, ?, ?, ?, ?, ?)'
    );
    const defaults: Array<[string, string, string, number]> = [
      ['safety', 'Safety', 'Crowd control, medical desk, exits and fire NOC', 1],
      ['artists', 'Artists', 'Headliner band, DJ night and travel', 2],
      ['events', 'Events', 'Stage competitions, workshops and talks', 3],
      ['food', 'Food', 'Student food court and artist hospitality', 4],
      ['decor', 'Decor', 'Signage, backdrop banners and entry arch', 5],
    ];
    for (const [slug, label, desc, rank] of defaults) {
      insertPriority.run(`prio-${crypto.randomUUID()}`, festId, slug, label, desc, rank);
    }
  });

  return getFestSetupBundle(db, userId, festId);
}

export function updateFestDetails(
  db: DatabaseSync,
  userId: string,
  festId: string,
  patch: Partial<{
    name: string;
    type: string;
    startDate: string;
    endDate: string;
    expectedCrowd: number;
    totalBudget: number;
    backupReserveTarget: number;
  }>
) {
  requireOrganiser(db, userId, festId);

  const current = getFestSetupBundle(db, userId, festId).festDetails;
  const next = {
    name: patch.name !== undefined ? patch.name.trim() : current.name,
    type: patch.type !== undefined ? patch.type.trim() : current.type,
    startDate: patch.startDate ?? current.startDate,
    endDate: patch.endDate ?? current.endDate,
    expectedCrowd: patch.expectedCrowd ?? current.expectedCrowd,
    totalBudget: patch.totalBudget ?? current.totalBudget,
    backupReserveTarget: patch.backupReserveTarget ?? current.backupReserveTarget,
  };

  if (!next.name) {
    throw new HttpError(400, 'Fest name is required.', 'VALIDATION_ERROR');
  }
  if (!next.startDate || !next.endDate || next.endDate < next.startDate) {
    throw new HttpError(400, 'End date must be on or after start date.', 'VALIDATION_ERROR');
  }
  if (next.expectedCrowd <= 0 || next.totalBudget <= 0 || next.backupReserveTarget < 0) {
    throw new HttpError(400, 'Expected crowd and total budget must be positive.', 'VALIDATION_ERROR');
  }

  const savedAt = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  withImmediateTransaction(db, () => {
    db.prepare(
      `UPDATE fests
       SET name = ?, type = ?, start_date = ?, end_date = ?, expected_crowd = ?, setup_draft_saved_at = ?
       WHERE id = ?`
    ).run(next.name, next.type, next.startDate, next.endDate, Math.round(next.expectedCrowd), savedAt, festId);

    db.prepare(
      'UPDATE fest_budget_settings SET total_budget = ?, backup_reserve_target = ? WHERE fest_id = ?'
    ).run(Math.round(next.totalBudget), Math.round(next.backupReserveTarget), festId);
  });

  return getFestSetupBundle(db, userId, festId);
}

export function reorderFestPriorities(
  db: DatabaseSync,
  userId: string,
  festId: string,
  orderedIds: string[]
) {
  requireOrganiser(db, userId, festId);
  if (orderedIds.length === 0) {
    throw new HttpError(400, 'Priority order cannot be empty.', 'VALIDATION_ERROR');
  }

  withImmediateTransaction(db, () => {
    const stmt = db.prepare('UPDATE fest_priorities SET rank = ? WHERE id = ? AND fest_id = ?');
    orderedIds.forEach((id, idx) => {
      stmt.run(idx + 1, id, festId);
    });
  });

  return queryAll<{ id: string; slug: string; label: string; description: string; rank: number }>(
    db.prepare('SELECT id, slug, label, description, rank FROM fest_priorities WHERE fest_id = ? ORDER BY rank ASC'),
    festId
  );
}

export function listVenues(db: DatabaseSync, userId: string, festId: string): DbVenue[] {
  requireOrganiser(db, userId, festId);
  const rows = queryAll<RawVenueRow>(
    db.prepare('SELECT * FROM venues WHERE fest_id = ? ORDER BY sort_order ASC, name ASC'),
    festId
  );
  return rows.map(mapVenue);
}

export function createVenue(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: {
    name: string;
    type: 'Indoor' | 'Outdoor';
    capacity: number;
    exits: number;
    powerPoints: number;
    x?: number;
    y?: number;
    w?: number;
    h?: number;
  }
): DbVenue {
  requireOrganiser(db, userId, festId);
  if (!input.name.trim()) {
    throw new HttpError(400, 'Venue name is required.', 'VALIDATION_ERROR');
  }
  if (input.type !== 'Indoor' && input.type !== 'Outdoor') {
    throw new HttpError(400, 'Venue type must be Indoor or Outdoor.', 'VALIDATION_ERROR');
  }
  if (input.capacity < 0 || input.exits < 0 || input.powerPoints < 0) {
    throw new HttpError(400, 'Capacity, exits, and power points must be non-negative.', 'VALIDATION_ERROR');
  }

  const venueId = `venue-${crypto.randomUUID()}`;
  withImmediateTransaction(db, () => {
    const countRow = queryOne<{ cnt: number }>(
      db.prepare('SELECT COUNT(*) AS cnt FROM venues WHERE fest_id = ?'),
      festId
    );
    const sortOrder = (countRow?.cnt ?? 0) + 1;

    db.prepare(
      `INSERT INTO venues (
        id, fest_id, name, type, capacity, exits, exits_detail,
        power_points, power_points_detail, x, y, w, h, status, sort_order
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Setup', ?)`
    ).run(
      venueId,
      festId,
      input.name.trim(),
      input.type,
      Math.round(input.capacity),
      Math.round(input.exits),
      `${Math.round(input.exits)} exits`,
      Math.round(input.powerPoints),
      `${Math.round(input.powerPoints)} points`,
      input.x ?? 8,
      input.y ?? 12,
      input.w ?? 26,
      input.h ?? 26,
      sortOrder
    );
  });

  const row = queryOne<RawVenueRow>(db.prepare('SELECT * FROM venues WHERE id = ?'), venueId)!;
  return mapVenue(row);
}

export function loadSampleVenues(db: DatabaseSync, userId: string, festId: string): DbVenue[] {
  requireOrganiser(db, userId, festId);

  const samples: Array<{
    slug: string;
    name: string;
    type: 'Indoor' | 'Outdoor';
    capacity: number;
    exits: number;
    exitsDetail: string;
    powerPoints: number;
    powerPointsDetail: string;
    x: number;
    y: number;
    w: number;
    h: number;
  }> = [
    {
      slug: 'main-ground',
      name: 'Main Ground',
      type: 'Outdoor',
      capacity: 2000,
      exits: 4,
      exitsDetail: '4 exits (North, East, South, Gate 3)',
      powerPoints: 6,
      powerPointsDetail: '6 points',
      x: 8,
      y: 12,
      w: 38,
      h: 36,
    },
    {
      slug: 'auditorium',
      name: 'Auditorium',
      type: 'Indoor',
      capacity: 600,
      exits: 3,
      exitsDetail: '3 exits (Main foyer, Left wing, Backstage)',
      powerPoints: 4,
      powerPointsDetail: '4 points',
      x: 54,
      y: 12,
      w: 36,
      h: 32,
    },
    {
      slug: 'seminar-a',
      name: 'Seminar Hall A',
      type: 'Indoor',
      capacity: 180,
      exits: 2,
      exitsDetail: '2 exits (Corridor front, Rear stair)',
      powerPoints: 2,
      powerPointsDetail: '2 points',
      x: 35,
      y: 52,
      w: 24,
      h: 18,
    },
    {
      slug: 'food-court',
      name: 'Food Court Lawn',
      type: 'Outdoor',
      capacity: 500,
      exits: 3,
      exitsDetail: '3 exits (Gate 1 side, Central walk, West lane)',
      powerPoints: 4,
      powerPointsDetail: '4 points',
      x: 8,
      y: 60,
      w: 24,
      h: 28,
    },
    {
      slug: 'amphitheatre',
      name: 'Amphitheatre',
      type: 'Outdoor',
      capacity: 350,
      exits: 2,
      exitsDetail: '2 exits (East steps, West steps)',
      powerPoints: 2,
      powerPointsDetail: '2 points',
      x: 64,
      y: 56,
      w: 26,
      h: 30,
    },
  ];

  withImmediateTransaction(db, () => {
    const existingCount =
      queryOne<{ cnt: number }>(db.prepare('SELECT COUNT(*) AS cnt FROM venues WHERE fest_id = ?'), festId)
        ?.cnt ?? 0;

    if (existingCount === 0) {
      const stmt = db.prepare(
        `INSERT INTO venues (
          id, fest_id, slug, name, type, capacity, exits, exits_detail,
          power_points, power_points_detail, x, y, w, h, status, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Setup', ?)`
      );
      samples.forEach((s, idx) => {
        stmt.run(
          `venue-${crypto.randomUUID()}`,
          festId,
          s.slug,
          s.name,
          s.type,
          s.capacity,
          s.exits,
          s.exitsDetail,
          s.powerPoints,
          s.powerPointsDetail,
          s.x,
          s.y,
          s.w,
          s.h,
          idx + 1
        );
      });
    }
  });

  return listVenues(db, userId, festId);
}

export function updateVenue(
  db: DatabaseSync,
  userId: string,
  festId: string,
  venueId: string,
  patch: Partial<{
    name: string;
    type: 'Indoor' | 'Outdoor';
    capacity: number;
    exits: number;
    powerPoints: number;
    x: number;
    y: number;
    w: number;
    h: number;
    status: 'Ready' | 'Setup' | 'Problem';
    problemNote: string | null;
  }>
): DbVenue {
  requireOrganiser(db, userId, festId);

  return withImmediateTransaction(db, () => {
    const existing = queryOne<RawVenueRow>(
      db.prepare('SELECT * FROM venues WHERE id = ? AND fest_id = ?'),
      venueId,
      festId
    );
    if (!existing) {
      throw new HttpError(404, 'Venue not found.', 'NOT_FOUND');
    }

    const nextName = patch.name !== undefined ? patch.name.trim() : existing.name;
    if (!nextName) {
      throw new HttpError(400, 'Venue name is required.', 'VALIDATION_ERROR');
    }

    const nextType = patch.type ?? existing.type;
    if (nextType !== 'Indoor' && nextType !== 'Outdoor') {
      throw new HttpError(400, 'Venue type must be Indoor or Outdoor.', 'VALIDATION_ERROR');
    }

    const nextStatus = patch.status ?? existing.status;
    if (nextStatus !== 'Ready' && nextStatus !== 'Setup' && nextStatus !== 'Problem') {
      throw new HttpError(400, 'Invalid venue status.', 'VALIDATION_ERROR');
    }

    const nextProblemNote =
      nextStatus === 'Problem'
        ? (patch.problemNote ?? existing.problem_note ?? 'Issue logged. Check with team lead.')
        : null;

    const nextCap = patch.capacity ?? existing.capacity;
    const nextExits = patch.exits ?? existing.exits;
    const nextPower = patch.powerPoints ?? existing.power_points;

    if (nextCap < 0 || nextExits < 0 || nextPower < 0) {
      throw new HttpError(400, 'Capacity, exits, and power points must be non-negative.', 'VALIDATION_ERROR');
    }

    const nextExitsDetail =
      patch.exits !== undefined && patch.exits !== existing.exits
        ? `${Math.round(nextExits)} exits`
        : existing.exits_detail ?? `${Math.round(nextExits)} exits`;

    const nextPowerDetail =
      patch.powerPoints !== undefined && patch.powerPoints !== existing.power_points
        ? `${Math.round(nextPower)} points`
        : existing.power_points_detail ?? `${Math.round(nextPower)} points`;

    db.prepare(
      `UPDATE venues
       SET name = ?, type = ?, capacity = ?, exits = ?, exits_detail = ?,
           power_points = ?, power_points_detail = ?,
           x = ?, y = ?, w = ?, h = ?, status = ?, problem_note = ?
       WHERE id = ? AND fest_id = ?`
    ).run(
      nextName,
      nextType,
      Math.round(nextCap),
      Math.round(nextExits),
      nextExitsDetail,
      Math.round(nextPower),
      nextPowerDetail,
      patch.x ?? existing.x,
      patch.y ?? existing.y,
      patch.w ?? existing.w,
      patch.h ?? existing.h,
      nextStatus,
      nextProblemNote,
      venueId,
      festId
    );

    const updated = queryOne<RawVenueRow>(db.prepare('SELECT * FROM venues WHERE id = ?'), venueId)!;
    return mapVenue(updated);
  });
}

export function deleteVenue(
  db: DatabaseSync,
  userId: string,
  festId: string,
  venueId: string
): void {
  requireOrganiser(db, userId, festId);
  withImmediateTransaction(db, () => {
    const info = db
      .prepare('DELETE FROM venues WHERE id = ? AND fest_id = ?')
      .run(venueId, festId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Venue not found.', 'NOT_FOUND');
    }
  });
}

export function saveBlueprintRecord(
  db: DatabaseSync,
  userId: string,
  festId: string,
  uploadDir: string,
  fileName: string,
  storageKey: string
) {
  requireOrganiser(db, userId, festId);
  const existing = queryOne<{ blueprint_storage_key: string | null }>(
    db.prepare('SELECT blueprint_storage_key FROM fests WHERE id = ?'),
    festId
  );
  if (!existing) {
    throw new HttpError(404, 'Fest not found.', 'NOT_FOUND');
  }

  withImmediateTransaction(db, () => {
    db.prepare(
      'UPDATE fests SET blueprint_file_name = ?, blueprint_storage_key = ? WHERE id = ?'
    ).run(fileName, storageKey, festId);
  });

  if (existing.blueprint_storage_key && existing.blueprint_storage_key !== storageKey) {
    const oldPath = path.resolve(uploadDir, existing.blueprint_storage_key);
    if (oldPath.startsWith(path.resolve(uploadDir)) && fs.existsSync(oldPath)) {
      fs.unlinkSync(oldPath);
    }
  }

  return { blueprintFileName: fileName, hasBlueprintFile: true };
}

export function resolveBlueprintFile(
  db: DatabaseSync,
  userId: string,
  festId: string,
  uploadDir: string
): { filePath: string; fileName: string } {
  requireOrganiser(db, userId, festId);
  const row = queryOne<{ blueprint_file_name: string | null; blueprint_storage_key: string | null }>(
    db.prepare('SELECT blueprint_file_name, blueprint_storage_key FROM fests WHERE id = ?'),
    festId
  );
  if (!row?.blueprint_storage_key) {
    throw new HttpError(404, 'No blueprint uploaded for this fest.', 'NOT_FOUND');
  }

  const root = path.resolve(uploadDir);
  const resolved = path.resolve(root, row.blueprint_storage_key);
  if (!resolved.startsWith(root + path.sep) || !fs.existsSync(resolved)) {
    throw new HttpError(404, 'Blueprint file missing on disk.', 'NOT_FOUND');
  }

  return {
    filePath: resolved,
    fileName: row.blueprint_file_name ?? path.basename(resolved),
  };
}

