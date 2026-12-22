PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS fests (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  expected_crowd INTEGER NOT NULL CHECK (expected_crowd > 0),
  blueprint_file_name TEXT,
  blueprint_storage_key TEXT,
  setup_draft_saved_at TEXT,
  active_plan TEXT NOT NULL DEFAULT 'balanced' CHECK (active_plan IN ('save', 'balanced', 'big')),
  active_scenario_id TEXT,
  what_if_decision TEXT NOT NULL DEFAULT 'pending' CHECK (what_if_decision IN ('pending', 'accepted', 'rejected')),
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (end_date >= start_date)
);

CREATE TABLE IF NOT EXISTS fest_budget_settings (
  fest_id TEXT PRIMARY KEY REFERENCES fests(id) ON DELETE CASCADE,
  total_budget INTEGER NOT NULL CHECK (total_budget > 0),
  backup_reserve_target INTEGER NOT NULL CHECK (backup_reserve_target >= 0)
);

CREATE TABLE IF NOT EXISTS fest_members (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('organiser', 'volunteer')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (fest_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_fest_members_user ON fest_members(user_id);

CREATE TABLE IF NOT EXISTS fest_priorities (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  label TEXT NOT NULL,
  description TEXT NOT NULL,
  rank INTEGER NOT NULL CHECK (rank >= 1),
  UNIQUE (fest_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_fest_priorities_fest_rank ON fest_priorities(fest_id, rank);

CREATE TABLE IF NOT EXISTS venues (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  slug TEXT,
  name TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('Indoor', 'Outdoor')),
  capacity INTEGER NOT NULL CHECK (capacity >= 0),
  exits INTEGER NOT NULL DEFAULT 1 CHECK (exits >= 0),
  exits_detail TEXT,
  power_points INTEGER NOT NULL DEFAULT 0 CHECK (power_points >= 0),
  power_points_detail TEXT,
  x REAL NOT NULL DEFAULT 8,
  y REAL NOT NULL DEFAULT 12,
  w REAL NOT NULL DEFAULT 24,
  h REAL NOT NULL DEFAULT 24,
  status TEXT NOT NULL DEFAULT 'Setup' CHECK (status IN ('Ready', 'Setup', 'Problem')),
  problem_note TEXT,
  team_lead_name TEXT,
  team_lead_phone TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (fest_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_venues_fest ON venues(fest_id, sort_order);

CREATE TABLE IF NOT EXISTS schedule_slots (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  venue_id TEXT NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  day INTEGER NOT NULL CHECK (day >= 1),
  title TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('event', 'setup')),
  start_hour INTEGER NOT NULL CHECK (start_hour >= 0 AND start_hour < 24),
  end_hour INTEGER NOT NULL CHECK (end_hour > start_hour AND end_hour <= 24),
  clash INTEGER NOT NULL DEFAULT 0 CHECK (clash IN (0, 1)),
  clash_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_schedule_slots_lookup ON schedule_slots(fest_id, day, venue_id, start_hour);

CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  area TEXT NOT NULL,
  owner TEXT NOT NULL,
  due_label TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Overdue', 'Due today', 'In progress', 'On track', 'Done')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_tasks_fest ON tasks(fest_id);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  requester TEXT NOT NULL,
  amount_or_type TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Overdue', 'Waiting', 'Ready', 'Approved')),
  notes TEXT NOT NULL DEFAULT '',
  approved_by TEXT REFERENCES users(id),
  approved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_approvals_fest ON approvals(fest_id);

CREATE TABLE IF NOT EXISTS budget_plans (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  tier TEXT NOT NULL CHECK (tier IN ('save', 'balanced', 'big')),
  name TEXT NOT NULL,
  UNIQUE (fest_id, tier)
);

CREATE TABLE IF NOT EXISTS budget_items (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  priority TEXT NOT NULL CHECK (priority IN ('Must-have', 'Optional')),
  paid INTEGER NOT NULL DEFAULT 0 CHECK (paid >= 0),
  due_date TEXT NOT NULL DEFAULT '—',
  note TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_budget_items_fest ON budget_items(fest_id, sort_order);

CREATE TABLE IF NOT EXISTS budget_plan_allocations (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  budget_plan_id TEXT NOT NULL REFERENCES budget_plans(id) ON DELETE CASCADE,
  budget_item_id TEXT NOT NULL REFERENCES budget_items(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL DEFAULT 0 CHECK (amount >= 0),
  UNIQUE (budget_plan_id, budget_item_id)
);

CREATE TABLE IF NOT EXISTS what_if_scenarios (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  funding_change INTEGER NOT NULL,
  target_plan TEXT NOT NULL CHECK (target_plan IN ('save', 'balanced', 'big')),
  UNIQUE (fest_id, slug)
);

CREATE TABLE IF NOT EXISTS what_if_scenario_rows (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  scenario_id TEXT NOT NULL REFERENCES what_if_scenarios(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  before_amount INTEGER NOT NULL,
  after_amount INTEGER NOT NULL,
  reason TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vendors (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  service TEXT NOT NULL,
  quote INTEGER NOT NULL CHECK (quote >= 0),
  status TEXT NOT NULL CHECK (status IN ('Pending', 'Quoted', 'Confirmed', 'Overdue', 'Paid', 'Partial')),
  deadline TEXT NOT NULL,
  backup_vendor TEXT NOT NULL DEFAULT '',
  backup_phone TEXT NOT NULL DEFAULT '',
  contact_person TEXT NOT NULL DEFAULT '',
  phone TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  draft_subject TEXT NOT NULL DEFAULT '',
  draft_body TEXT NOT NULL DEFAULT '',
  last_sent_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_vendors_fest ON vendors(fest_id);

CREATE TABLE IF NOT EXISTS team_leads (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  area TEXT NOT NULL,
  phone TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_team_leads_fest ON team_leads(fest_id);

CREATE TABLE IF NOT EXISTS volunteers (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  year TEXT,
  preferred_role TEXT,
  is_spare INTEGER NOT NULL DEFAULT 0 CHECK (is_spare IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_volunteers_fest ON volunteers(fest_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_volunteers_fest_user ON volunteers(fest_id, user_id) WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS shifts (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  day INTEGER NOT NULL CHECK (day >= 1),
  role TEXT NOT NULL,
  venue_id TEXT REFERENCES venues(id) ON DELETE SET NULL,
  venue_label TEXT NOT NULL,
  time_range TEXT NOT NULL,
  hours INTEGER NOT NULL CHECK (hours > 0 AND hours <= 6),
  required_count INTEGER NOT NULL CHECK (required_count > 0),
  team_lead_id TEXT NOT NULL REFERENCES team_leads(id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_shifts_fest_day ON shifts(fest_id, day);

CREATE TABLE IF NOT EXISTS shift_assignments (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  shift_id TEXT NOT NULL REFERENCES shifts(id) ON DELETE CASCADE,
  volunteer_id TEXT NOT NULL REFERENCES volunteers(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'Confirmed' CHECK (status IN ('Confirmed', 'Pending', 'Replacement requested')),
  cannot_attend_reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (shift_id, volunteer_id)
);

CREATE INDEX IF NOT EXISTS idx_shift_assignments_vol ON shift_assignments(volunteer_id, status);
CREATE INDEX IF NOT EXISTS idx_shift_assignments_shift ON shift_assignments(shift_id, status);

CREATE TABLE IF NOT EXISTS risks (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  likelihood INTEGER NOT NULL CHECK (likelihood BETWEEN 1 AND 5),
  impact INTEGER NOT NULL CHECK (impact BETWEEN 1 AND 5),
  score INTEGER GENERATED ALWAYS AS (likelihood * impact) STORED,
  owner TEXT NOT NULL,
  warning_sign TEXT NOT NULL,
  action_plan TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Open', 'Watch', 'Mitigated'))
);

CREATE INDEX IF NOT EXISTS idx_risks_fest_score ON risks(fest_id, score DESC);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  reported_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reporter TEXT NOT NULL,
  venue TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('Power issue', 'Crowd queue', 'Medical help', 'Missing gear')),
  note TEXT NOT NULL,
  reported_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Resolved')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_incidents_fest ON incidents(fest_id, created_at DESC);

CREATE TABLE IF NOT EXISTS sponsors (
  id TEXT PRIMARY KEY,
  fest_id TEXT NOT NULL REFERENCES fests(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  tier TEXT NOT NULL,
  promised INTEGER NOT NULL CHECK (promised >= 0),
  received INTEGER NOT NULL DEFAULT 0 CHECK (received >= 0),
  due_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Received', 'Partial', 'Promised', 'Withdrawn'))
);

CREATE INDEX IF NOT EXISTS idx_sponsors_fest ON sponsors(fest_id);

-- =========================================================================
-- Database Integrity Triggers
-- =========================================================================

-- 1) Volunteer 6-hour daily cap & shift capacity check on INSERT
CREATE TRIGGER IF NOT EXISTS trg_shift_assignments_insert
BEFORE INSERT ON shift_assignments
BEGIN
  SELECT CASE
    WHEN (SELECT fest_id FROM shifts WHERE id = NEW.shift_id) IS NULL
      OR (SELECT fest_id FROM shifts WHERE id = NEW.shift_id) <> NEW.fest_id
      OR (SELECT fest_id FROM volunteers WHERE id = NEW.volunteer_id) <> NEW.fest_id
    THEN RAISE(ABORT, 'FEST_MISMATCH: Shift and volunteer must belong to the same fest.')
  END;

  SELECT CASE
    WHEN NEW.status IN ('Confirmed', 'Pending') AND (
      SELECT COUNT(*)
      FROM shift_assignments
      WHERE shift_id = NEW.shift_id
        AND status IN ('Confirmed', 'Pending')
    ) >= (SELECT required_count FROM shifts WHERE id = NEW.shift_id)
    THEN RAISE(ABORT, 'SHIFT_FULL: This shift is already full.')
  END;

  SELECT CASE
    WHEN NEW.status IN ('Confirmed', 'Pending') AND (
      COALESCE((
        SELECT SUM(s.hours)
        FROM shift_assignments sa
        JOIN shifts s ON s.id = sa.shift_id
        WHERE sa.volunteer_id = NEW.volunteer_id
          AND sa.status IN ('Confirmed', 'Pending')
          AND s.day = (SELECT day FROM shifts WHERE id = NEW.shift_id)
      ), 0) + (SELECT hours FROM shifts WHERE id = NEW.shift_id)
    ) > 6
    THEN RAISE(ABORT, 'VOLUNTEER_HOURS_EXCEEDED: Volunteer cannot exceed 6 hours per day.')
  END;
END;

-- 2) Volunteer 6-hour daily cap & shift capacity check on UPDATE (covers Undo / reassign)
CREATE TRIGGER IF NOT EXISTS trg_shift_assignments_update
BEFORE UPDATE OF status, shift_id, volunteer_id, fest_id ON shift_assignments
BEGIN
  SELECT CASE
    WHEN (SELECT fest_id FROM shifts WHERE id = NEW.shift_id) <> NEW.fest_id
      OR (SELECT fest_id FROM volunteers WHERE id = NEW.volunteer_id) <> NEW.fest_id
    THEN RAISE(ABORT, 'FEST_MISMATCH: Shift and volunteer must belong to the same fest.')
  END;

  SELECT CASE
    WHEN NEW.status IN ('Confirmed', 'Pending') AND (
      SELECT COUNT(*)
      FROM shift_assignments
      WHERE shift_id = NEW.shift_id
        AND id <> OLD.id
        AND status IN ('Confirmed', 'Pending')
    ) >= (SELECT required_count FROM shifts WHERE id = NEW.shift_id)
    THEN RAISE(ABORT, 'SHIFT_FULL: This shift is already full.')
  END;

  SELECT CASE
    WHEN NEW.status IN ('Confirmed', 'Pending') AND (
      COALESCE((
        SELECT SUM(s.hours)
        FROM shift_assignments sa
        JOIN shifts s ON s.id = sa.shift_id
        WHERE sa.volunteer_id = NEW.volunteer_id
          AND sa.id <> OLD.id
          AND sa.status IN ('Confirmed', 'Pending')
          AND s.day = (SELECT day FROM shifts WHERE id = NEW.shift_id)
      ), 0) + (SELECT hours FROM shifts WHERE id = NEW.shift_id)
    ) > 6
    THEN RAISE(ABORT, 'VOLUNTEER_HOURS_EXCEEDED: Volunteer cannot exceed 6 hours per day.')
  END;
END;

-- 3) Re-verify capacity & 6-hour rule if shift hours/day/required_count change
CREATE TRIGGER IF NOT EXISTS trg_shifts_update_guard
BEFORE UPDATE OF day, hours, required_count ON shifts
BEGIN
  SELECT CASE
    WHEN (
      SELECT COUNT(*)
      FROM shift_assignments
      WHERE shift_id = NEW.id AND status IN ('Confirmed', 'Pending')
    ) > NEW.required_count
    THEN RAISE(ABORT, 'SHIFT_FULL: Cannot reduce required_count below active assignments.')
  END;

  SELECT CASE
    WHEN EXISTS (
      SELECT 1
      FROM shift_assignments sa_target
      WHERE sa_target.shift_id = NEW.id
        AND sa_target.status IN ('Confirmed', 'Pending')
        AND (
          COALESCE((
            SELECT SUM(s.hours)
            FROM shift_assignments sa
            JOIN shifts s ON s.id = sa.shift_id
            WHERE sa.volunteer_id = sa_target.volunteer_id
              AND sa.status IN ('Confirmed', 'Pending')
              AND s.id <> NEW.id
              AND s.day = NEW.day
          ), 0) + NEW.hours
        ) > 6
    )
    THEN RAISE(ABORT, 'VOLUNTEER_HOURS_EXCEEDED: Updating shift exceeds 6 hours per day for an assigned volunteer.')
  END;
END;

-- 4) Schedule slot venue/fest consistency
CREATE TRIGGER IF NOT EXISTS trg_schedule_slots_fest_check
BEFORE INSERT ON schedule_slots
BEGIN
  SELECT CASE
    WHEN (SELECT fest_id FROM venues WHERE id = NEW.venue_id) IS NULL
      OR (SELECT fest_id FROM venues WHERE id = NEW.venue_id) <> NEW.fest_id
    THEN RAISE(ABORT, 'FEST_MISMATCH: Schedule slot venue must belong to the same fest.')
  END;
END;

CREATE TRIGGER IF NOT EXISTS trg_schedule_slots_fest_check_upd
BEFORE UPDATE OF fest_id, venue_id ON schedule_slots
BEGIN
  SELECT CASE
    WHEN (SELECT fest_id FROM venues WHERE id = NEW.venue_id) IS NULL
      OR (SELECT fest_id FROM venues WHERE id = NEW.venue_id) <> NEW.fest_id
    THEN RAISE(ABORT, 'FEST_MISMATCH: Schedule slot venue must belong to the same fest.')
  END;
END;

-- 5) Automatic clash recalculation across ALL slots on INSERT / UPDATE / DELETE
CREATE TRIGGER IF NOT EXISTS trg_schedule_slots_recalc_ins
AFTER INSERT ON schedule_slots
BEGIN
  UPDATE schedule_slots
  SET
    clash = CASE
      WHEN EXISTS (
        SELECT 1 FROM schedule_slots a
        WHERE a.fest_id = schedule_slots.fest_id
          AND a.day = schedule_slots.day
          AND a.venue_id = schedule_slots.venue_id
          AND a.id <> schedule_slots.id
          AND a.start_hour < schedule_slots.end_hour
          AND a.end_hour > schedule_slots.start_hour
          AND (
            (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) < (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
            OR (
              (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) = (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
              AND (
                a.start_hour < schedule_slots.start_hour
                OR (a.start_hour = schedule_slots.start_hour AND a.end_hour < schedule_slots.end_hour)
                OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at < schedule_slots.created_at)
                OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at = schedule_slots.created_at AND a.id < schedule_slots.id)
              )
            )
          )
      ) THEN 1 ELSE 0
    END,
    clash_reason = (
      SELECT a.title || ' overlaps with ' || schedule_slots.title || ' at the same venue.'
      FROM schedule_slots a
      WHERE a.fest_id = schedule_slots.fest_id
        AND a.day = schedule_slots.day
        AND a.venue_id = schedule_slots.venue_id
        AND a.id <> schedule_slots.id
        AND a.start_hour < schedule_slots.end_hour
        AND a.end_hour > schedule_slots.start_hour
        AND (
          (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) < (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
          OR (
            (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) = (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
            AND (
              a.start_hour < schedule_slots.start_hour
              OR (a.start_hour = schedule_slots.start_hour AND a.end_hour < schedule_slots.end_hour)
              OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at < schedule_slots.created_at)
              OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at = schedule_slots.created_at AND a.id < schedule_slots.id)
            )
          )
        )
      ORDER BY (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END), a.start_hour, a.end_hour, a.created_at, a.id
      LIMIT 1
    )
  WHERE fest_id = NEW.fest_id AND day = NEW.day;
END;

CREATE TRIGGER IF NOT EXISTS trg_schedule_slots_recalc_upd
AFTER UPDATE OF venue_id, day, start_hour, end_hour, kind, title ON schedule_slots
BEGIN
  UPDATE schedule_slots
  SET
    clash = CASE
      WHEN EXISTS (
        SELECT 1 FROM schedule_slots a
        WHERE a.fest_id = schedule_slots.fest_id
          AND a.day = schedule_slots.day
          AND a.venue_id = schedule_slots.venue_id
          AND a.id <> schedule_slots.id
          AND a.start_hour < schedule_slots.end_hour
          AND a.end_hour > schedule_slots.start_hour
          AND (
            (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) < (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
            OR (
              (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) = (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
              AND (
                a.start_hour < schedule_slots.start_hour
                OR (a.start_hour = schedule_slots.start_hour AND a.end_hour < schedule_slots.end_hour)
                OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at < schedule_slots.created_at)
                OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at = schedule_slots.created_at AND a.id < schedule_slots.id)
              )
            )
          )
      ) THEN 1 ELSE 0
    END,
    clash_reason = (
      SELECT a.title || ' overlaps with ' || schedule_slots.title || ' at the same venue.'
      FROM schedule_slots a
      WHERE a.fest_id = schedule_slots.fest_id
        AND a.day = schedule_slots.day
        AND a.venue_id = schedule_slots.venue_id
        AND a.id <> schedule_slots.id
        AND a.start_hour < schedule_slots.end_hour
        AND a.end_hour > schedule_slots.start_hour
        AND (
          (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) < (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
          OR (
            (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) = (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
            AND (
              a.start_hour < schedule_slots.start_hour
              OR (a.start_hour = schedule_slots.start_hour AND a.end_hour < schedule_slots.end_hour)
              OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at < schedule_slots.created_at)
              OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at = schedule_slots.created_at AND a.id < schedule_slots.id)
            )
          )
        )
      ORDER BY (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END), a.start_hour, a.end_hour, a.created_at, a.id
      LIMIT 1
    )
  WHERE (fest_id = NEW.fest_id AND day = NEW.day)
     OR (fest_id = OLD.fest_id AND day = OLD.day);
END;

CREATE TRIGGER IF NOT EXISTS trg_schedule_slots_recalc_del
AFTER DELETE ON schedule_slots
BEGIN
  UPDATE schedule_slots
  SET
    clash = CASE
      WHEN EXISTS (
        SELECT 1 FROM schedule_slots a
        WHERE a.fest_id = schedule_slots.fest_id
          AND a.day = schedule_slots.day
          AND a.venue_id = schedule_slots.venue_id
          AND a.id <> schedule_slots.id
          AND a.start_hour < schedule_slots.end_hour
          AND a.end_hour > schedule_slots.start_hour
          AND (
            (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) < (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
            OR (
              (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) = (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
              AND (
                a.start_hour < schedule_slots.start_hour
                OR (a.start_hour = schedule_slots.start_hour AND a.end_hour < schedule_slots.end_hour)
                OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at < schedule_slots.created_at)
                OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at = schedule_slots.created_at AND a.id < schedule_slots.id)
              )
            )
          )
      ) THEN 1 ELSE 0
    END,
    clash_reason = (
      SELECT a.title || ' overlaps with ' || schedule_slots.title || ' at the same venue.'
      FROM schedule_slots a
      WHERE a.fest_id = schedule_slots.fest_id
        AND a.day = schedule_slots.day
        AND a.venue_id = schedule_slots.venue_id
        AND a.id <> schedule_slots.id
        AND a.start_hour < schedule_slots.end_hour
        AND a.end_hour > schedule_slots.start_hour
        AND (
          (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) < (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
          OR (
            (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END) = (CASE WHEN schedule_slots.kind = 'event' THEN 0 ELSE 1 END)
            AND (
              a.start_hour < schedule_slots.start_hour
              OR (a.start_hour = schedule_slots.start_hour AND a.end_hour < schedule_slots.end_hour)
              OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at < schedule_slots.created_at)
              OR (a.start_hour = schedule_slots.start_hour AND a.end_hour = schedule_slots.end_hour AND a.created_at = schedule_slots.created_at AND a.id < schedule_slots.id)
            )
          )
        )
      ORDER BY (CASE WHEN a.kind = 'event' THEN 0 ELSE 1 END), a.start_hour, a.end_hour, a.created_at, a.id
      LIMIT 1
    )
  WHERE fest_id = OLD.fest_id AND day = OLD.day;
END;

