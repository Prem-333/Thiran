import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { HttpError, requireOrganiser } from '../auth/access.ts';
import { queryAll, queryOne, withImmediateTransaction } from '../db/database.ts';

export type BudgetPlanTier = 'save' | 'balanced' | 'big';
export type TaskStatus = 'Overdue' | 'Due today' | 'In progress' | 'On track' | 'Done';
export type ApprovalStatus = 'Overdue' | 'Waiting' | 'Ready' | 'Approved';
export type VendorStatus = 'Pending' | 'Quoted' | 'Confirmed' | 'Overdue' | 'Paid' | 'Partial';
export type RiskStatus = 'Open' | 'Watch' | 'Mitigated';

export interface DbBudgetSummary {
  activePlan: BudgetPlanTier;
  totalBudgetSetting: number;
  backupReserveTarget: number;
  reserveWarning: string | null;
  items: Array<{
    id: string;
    category: string;
    priority: 'Must-have' | 'Optional';
    amounts: Record<BudgetPlanTier, number>;
    paid: number;
    dueDate: string;
    note: string | null;
  }>;
}

export function getBudgetForOrganiser(
  db: DatabaseSync,
  userId: string,
  festId: string
): DbBudgetSummary {
  requireOrganiser(db, userId, festId);

  const fest = queryOne<{
    active_plan: BudgetPlanTier;
    total_budget: number;
    backup_reserve_target: number;
  }>(
    db.prepare(
      `SELECT f.active_plan, bs.total_budget, bs.backup_reserve_target
       FROM fests f
       JOIN fest_budget_settings bs ON bs.fest_id = f.id
       WHERE f.id = ?`
    ),
    festId
  );

  if (!fest) {
    throw new HttpError(404, 'Fest budget settings not found.', 'NOT_FOUND');
  }

  const items = queryAll<{
    id: string;
    category: string;
    priority: 'Must-have' | 'Optional';
    paid: number;
    due_date: string;
    note: string | null;
  }>(
    db.prepare(
      `SELECT id, category, priority, paid, due_date, note
       FROM budget_items WHERE fest_id = ? ORDER BY sort_order ASC, id ASC`
    ),
    festId
  );

  const allocs = queryAll<{
    budget_item_id: string;
    tier: BudgetPlanTier;
    amount: number;
  }>(
    db.prepare(
      `SELECT a.budget_item_id, p.tier, a.amount
       FROM budget_plan_allocations a
       JOIN budget_plans p ON p.id = a.budget_plan_id
       WHERE a.fest_id = ?`
    ),
    festId
  );

  const byItem = new Map<string, Record<BudgetPlanTier, number>>();
  for (const row of allocs) {
    const map = byItem.get(row.budget_item_id) ?? { save: 0, balanced: 0, big: 0 };
    map[row.tier] = row.amount;
    byItem.set(row.budget_item_id, map);
  }

  const minReserve = Math.round(fest.total_budget * 0.1);
  const reserveWarning =
    fest.backup_reserve_target < minReserve
      ? `Backup reserve (${fest.backup_reserve_target}) is below 10% of total budget (${minReserve}).`
      : null;

  return {
    activePlan: fest.active_plan,
    totalBudgetSetting: fest.total_budget,
    backupReserveTarget: fest.backup_reserve_target,
    reserveWarning,
    items: items.map((it) => ({
      id: it.id,
      category: it.category,
      priority: it.priority,
      amounts: byItem.get(it.id) ?? { save: 0, balanced: 0, big: 0 },
      paid: it.paid,
      dueDate: it.due_date,
      note: it.note,
    })),
  };
}

export function switchActiveBudgetPlan(
  db: DatabaseSync,
  userId: string,
  festId: string,
  plan: BudgetPlanTier
): DbBudgetSummary {
  requireOrganiser(db, userId, festId);
  if (plan !== 'save' && plan !== 'balanced' && plan !== 'big') {
    throw new HttpError(400, 'Invalid budget plan tier.', 'VALIDATION_ERROR');
  }
  withImmediateTransaction(db, () => {
    db.prepare('UPDATE fests SET active_plan = ? WHERE id = ?').run(plan, festId);
  });
  return getBudgetForOrganiser(db, userId, festId);
}

export function addBudgetItem(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: {
    category: string;
    priority: 'Must-have' | 'Optional';
    amount: number;
    paid: number;
    dueDate: string;
  }
): DbBudgetSummary {
  requireOrganiser(db, userId, festId);
  if (!input.category.trim()) {
    throw new HttpError(400, 'Category is required.', 'VALIDATION_ERROR');
  }
  if (input.priority !== 'Must-have' && input.priority !== 'Optional') {
    throw new HttpError(400, 'Invalid priority.', 'VALIDATION_ERROR');
  }
  if (input.amount < 0 || input.paid < 0) {
    throw new HttpError(400, 'Amounts must be non-negative.', 'VALIDATION_ERROR');
  }

  const itemId = `b-${crypto.randomUUID()}`;
  withImmediateTransaction(db, () => {
    const countRow = queryOne<{ cnt: number }>(
      db.prepare('SELECT COUNT(*) AS cnt FROM budget_items WHERE fest_id = ?'),
      festId
    );
    const sortOrder = (countRow?.cnt ?? 0) + 1;

    db.prepare(
      `INSERT INTO budget_items (id, fest_id, category, priority, paid, due_date, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      itemId,
      festId,
      input.category.trim(),
      input.priority,
      Math.round(input.paid),
      input.dueDate.trim() || '—',
      sortOrder
    );

    const plans = queryAll<{ id: string; tier: BudgetPlanTier }>(
      db.prepare('SELECT id, tier FROM budget_plans WHERE fest_id = ?'),
      festId
    );

    const insertAlloc = db.prepare(
      'INSERT INTO budget_plan_allocations (id, fest_id, budget_plan_id, budget_item_id, amount) VALUES (?, ?, ?, ?, ?)'
    );
    for (const p of plans) {
      const tierAmt =
        p.tier === 'save'
          ? Math.round(input.amount * 0.75)
          : p.tier === 'big'
          ? Math.round(input.amount * 1.25)
          : Math.round(input.amount);
      insertAlloc.run(`alloc-${crypto.randomUUID()}`, festId, p.id, itemId, tierAmt);
    }
  });

  return getBudgetForOrganiser(db, userId, festId);
}

export function updateBudgetPaid(
  db: DatabaseSync,
  userId: string,
  festId: string,
  itemId: string,
  paid: number
): DbBudgetSummary {
  requireOrganiser(db, userId, festId);
  if (!Number.isFinite(paid) || paid < 0) {
    throw new HttpError(400, 'Paid amount must be 0 or greater.', 'VALIDATION_ERROR');
  }

  withImmediateTransaction(db, () => {
    const info = db
      .prepare('UPDATE budget_items SET paid = ? WHERE id = ? AND fest_id = ?')
      .run(Math.round(paid), itemId, festId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Budget line item not found.', 'NOT_FOUND');
    }
  });

  return getBudgetForOrganiser(db, userId, festId);
}

export function getWhatIfState(db: DatabaseSync, userId: string, festId: string) {
  requireOrganiser(db, userId, festId);

  const fest = queryOne<{ active_scenario_id: string | null; what_if_decision: string }>(
    db.prepare('SELECT active_scenario_id, what_if_decision FROM fests WHERE id = ?'),
    festId
  );
  if (!fest) {
    throw new HttpError(404, 'Fest not found.', 'NOT_FOUND');
  }

  const scenarios = queryAll<{
    id: string;
    slug: string;
    title: string;
    description: string;
    funding_change: number;
    target_plan: BudgetPlanTier;
  }>(
    db.prepare(
      'SELECT id, slug, title, description, funding_change, target_plan FROM what_if_scenarios WHERE fest_id = ? ORDER BY id ASC'
    ),
    festId
  );

  const rows = queryAll<{
    scenario_id: string;
    category: string;
    before_amount: number;
    after_amount: number;
    reason: string;
  }>(
    db.prepare(
      'SELECT scenario_id, category, before_amount, after_amount, reason FROM what_if_scenario_rows WHERE fest_id = ? ORDER BY sort_order ASC'
    ),
    festId
  );

  const rowsByScenario = new Map<
    string,
    Array<{ category: string; before: number; after: number; reason: string }>
  >();
  for (const r of rows) {
    const arr = rowsByScenario.get(r.scenario_id) ?? [];
    arr.push({ category: r.category, before: r.before_amount, after: r.after_amount, reason: r.reason });
    rowsByScenario.set(r.scenario_id, arr);
  }

  return {
    activeScenarioId: fest.active_scenario_id,
    decision: fest.what_if_decision as 'pending' | 'accepted' | 'rejected',
    scenarios: scenarios.map((sc) => ({
      id: sc.id,
      slug: sc.slug,
      title: sc.title,
      description: sc.description,
      fundingChange: sc.funding_change,
      targetPlan: sc.target_plan,
      rows: rowsByScenario.get(sc.id) ?? [],
    })),
  };
}

export function selectWhatIfScenario(
  db: DatabaseSync,
  userId: string,
  festId: string,
  scenarioId: string
) {
  requireOrganiser(db, userId, festId);
  withImmediateTransaction(db, () => {
    const sc = queryOne<{ id: string }>(
      db.prepare('SELECT id FROM what_if_scenarios WHERE id = ? AND fest_id = ?'),
      scenarioId,
      festId
    );
    if (!sc) {
      throw new HttpError(404, 'Scenario not found.', 'NOT_FOUND');
    }
    db.prepare("UPDATE fests SET active_scenario_id = ?, what_if_decision = 'pending' WHERE id = ?").run(
      scenarioId,
      festId
    );
  });
  return getWhatIfState(db, userId, festId);
}

export function setWhatIfDecision(
  db: DatabaseSync,
  userId: string,
  festId: string,
  decision: 'rejected' | 'pending'
) {
  requireOrganiser(db, userId, festId);
  withImmediateTransaction(db, () => {
    db.prepare('UPDATE fests SET what_if_decision = ? WHERE id = ?').run(decision, festId);
  });
  return getWhatIfState(db, userId, festId);
}

export function applyWhatIfScenario(
  db: DatabaseSync,
  userId: string,
  festId: string,
  scenarioId: string
): DbBudgetSummary {
  requireOrganiser(db, userId, festId);

  withImmediateTransaction(db, () => {
    const scenario = queryOne<{ id: string; target_plan: BudgetPlanTier }>(
      db.prepare('SELECT id, target_plan FROM what_if_scenarios WHERE id = ? AND fest_id = ?'),
      scenarioId,
      festId
    );

    if (!scenario) {
      throw new HttpError(404, 'Scenario not found.', 'NOT_FOUND');
    }

    const rows = queryAll<{ category: string; after_amount: number }>(
      db.prepare('SELECT category, after_amount FROM what_if_scenario_rows WHERE scenario_id = ?'),
      scenario.id
    );

    const targetPlan = queryOne<{ id: string }>(
      db.prepare('SELECT id FROM budget_plans WHERE fest_id = ? AND tier = ?'),
      festId,
      scenario.target_plan
    );

    if (!targetPlan) {
      throw new HttpError(404, 'Target budget plan not found.', 'NOT_FOUND');
    }

    const findItem = db.prepare('SELECT id FROM budget_items WHERE fest_id = ? AND category = ?');
    const upsertAlloc = db.prepare(
      `INSERT INTO budget_plan_allocations (id, fest_id, budget_plan_id, budget_item_id, amount)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (budget_plan_id, budget_item_id) DO UPDATE SET amount = excluded.amount`
    );

    let nextTotal = 0;
    for (const r of rows) {
      nextTotal += r.after_amount;
      const item = queryOne<{ id: string }>(findItem, festId, r.category);
      if (item) {
        upsertAlloc.run(`${targetPlan.id}-${item.id}`, festId, targetPlan.id, item.id, r.after_amount);
      }
    }

    db.prepare(
      `UPDATE fests
       SET active_plan = ?, active_scenario_id = ?, what_if_decision = 'accepted'
       WHERE id = ?`
    ).run(scenario.target_plan, scenario.id, festId);

    db.prepare('UPDATE fest_budget_settings SET total_budget = ? WHERE fest_id = ?').run(
      nextTotal,
      festId
    );
  });

  return getBudgetForOrganiser(db, userId, festId);
}

// Tasks & Approvals
export function listTasksAndApprovals(db: DatabaseSync, userId: string, festId: string) {
  requireOrganiser(db, userId, festId);
  const tasks = queryAll<{
    id: string;
    title: string;
    area: string;
    owner: string;
    due_label: string;
    status: TaskStatus;
  }>(
    db.prepare('SELECT id, title, area, owner, due_label, status FROM tasks WHERE fest_id = ? ORDER BY created_at DESC, id ASC'),
    festId
  );

  const approvals = queryAll<{
    id: string;
    title: string;
    requester: string;
    amount_or_type: string;
    status: ApprovalStatus;
    notes: string;
  }>(
    db.prepare('SELECT id, title, requester, amount_or_type, status, notes FROM approvals WHERE fest_id = ? ORDER BY id ASC'),
    festId
  );

  return {
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      area: t.area,
      owner: t.owner,
      due: t.due_label,
      status: t.status,
    })),
    approvals: approvals.map((a) => ({
      id: a.id,
      title: a.title,
      requester: a.requester,
      amountOrType: a.amount_or_type,
      status: a.status,
      notes: a.notes,
    })),
  };
}

export function createTask(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: { title: string; area: string; owner: string; due: string; status: TaskStatus }
) {
  requireOrganiser(db, userId, festId);
  if (!input.title.trim()) {
    throw new HttpError(400, 'Task title is required.', 'VALIDATION_ERROR');
  }
  const id = `t-${crypto.randomUUID()}`;
  withImmediateTransaction(db, () => {
    db.prepare(
      'INSERT INTO tasks (id, fest_id, title, area, owner, due_label, status) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, festId, input.title.trim(), input.area, input.owner, input.due, input.status);
  });
  return listTasksAndApprovals(db, userId, festId).tasks;
}

export function toggleTaskDone(db: DatabaseSync, userId: string, festId: string, taskId: string) {
  requireOrganiser(db, userId, festId);
  withImmediateTransaction(db, () => {
    const existing = queryOne<{ status: TaskStatus }>(
      db.prepare('SELECT status FROM tasks WHERE id = ? AND fest_id = ?'),
      taskId,
      festId
    );
    if (!existing) {
      throw new HttpError(404, 'Task not found.', 'NOT_FOUND');
    }
    const nextStatus: TaskStatus = existing.status === 'Done' ? 'In progress' : 'Done';
    db.prepare('UPDATE tasks SET status = ? WHERE id = ? AND fest_id = ?').run(nextStatus, taskId, festId);
  });
  return listTasksAndApprovals(db, userId, festId).tasks;
}

export function updateTask(
  db: DatabaseSync,
  userId: string,
  festId: string,
  taskId: string,
  patch: Partial<{ title: string; area: string; owner: string; due: string; status: TaskStatus }>
) {
  requireOrganiser(db, userId, festId);
  const allowed: TaskStatus[] = ['Overdue', 'Due today', 'In progress', 'On track', 'Done'];
  if (patch.status !== undefined && !allowed.includes(patch.status)) {
    throw new HttpError(400, 'Invalid task status.', 'VALIDATION_ERROR');
  }
  withImmediateTransaction(db, () => {
    const existing = queryOne<{
      id: string;
      title: string;
      area: string;
      owner: string;
      due_label: string;
      status: TaskStatus;
    }>(
      db.prepare('SELECT id, title, area, owner, due_label, status FROM tasks WHERE id = ? AND fest_id = ?'),
      taskId,
      festId
    );
    if (!existing) {
      throw new HttpError(404, 'Task not found.', 'NOT_FOUND');
    }
    const nextTitle = patch.title !== undefined ? patch.title.trim() : existing.title;
    if (!nextTitle) {
      throw new HttpError(400, 'Task title is required.', 'VALIDATION_ERROR');
    }
    db.prepare(
      'UPDATE tasks SET title = ?, area = ?, owner = ?, due_label = ?, status = ? WHERE id = ? AND fest_id = ?'
    ).run(
      nextTitle,
      patch.area ?? existing.area,
      patch.owner ?? existing.owner,
      patch.due ?? existing.due_label,
      patch.status ?? existing.status,
      taskId,
      festId
    );
  });
  return listTasksAndApprovals(db, userId, festId).tasks;
}

export function deleteTask(db: DatabaseSync, userId: string, festId: string, taskId: string) {
  requireOrganiser(db, userId, festId);
  withImmediateTransaction(db, () => {
    const info = db
      .prepare('DELETE FROM tasks WHERE id = ? AND fest_id = ?')
      .run(taskId, festId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Task not found.', 'NOT_FOUND');
    }
  });
  return listTasksAndApprovals(db, userId, festId).tasks;
}

export function approveApprovalItem(
  db: DatabaseSync,
  userId: string,
  festId: string,
  approvalId: string
) {
  requireOrganiser(db, userId, festId);
  withImmediateTransaction(db, () => {
    const info = db
      .prepare(
        "UPDATE approvals SET status = 'Approved', approved_by = ?, approved_at = datetime('now') WHERE id = ? AND fest_id = ?"
      )
      .run(userId, approvalId, festId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Approval item not found.', 'NOT_FOUND');
    }
  });
  return listTasksAndApprovals(db, userId, festId).approvals;
}

export function updateApprovalStatus(
  db: DatabaseSync,
  userId: string,
  festId: string,
  approvalId: string,
  status: ApprovalStatus
) {
  requireOrganiser(db, userId, festId);
  const allowed: ApprovalStatus[] = ['Overdue', 'Waiting', 'Ready', 'Approved'];
  if (!allowed.includes(status)) {
    throw new HttpError(400, 'Invalid approval status.', 'VALIDATION_ERROR');
  }
  withImmediateTransaction(db, () => {
    const info =
      status === 'Approved'
        ? db
            .prepare(
              "UPDATE approvals SET status = ?, approved_by = ?, approved_at = datetime('now') WHERE id = ? AND fest_id = ?"
            )
            .run(status, userId, approvalId, festId)
        : db
            .prepare(
              'UPDATE approvals SET status = ?, approved_by = NULL, approved_at = NULL WHERE id = ? AND fest_id = ?'
            )
            .run(status, approvalId, festId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Approval item not found.', 'NOT_FOUND');
    }
  });
  return listTasksAndApprovals(db, userId, festId).approvals;
}

// Vendors
export function listVendorsForOrganiser(db: DatabaseSync, userId: string, festId: string) {
  requireOrganiser(db, userId, festId);
  return queryAll<{
    id: string;
    name: string;
    service: string;
    quote: number;
    status: VendorStatus;
    deadline: string;
    backup_vendor: string;
    backup_phone: string;
    contact_person: string;
    phone: string;
    email: string;
    draft_subject: string;
    draft_body: string;
    last_sent_at: string | null;
  }>(db.prepare('SELECT * FROM vendors WHERE fest_id = ? ORDER BY id ASC'), festId).map((v) => ({
    id: v.id,
    name: v.name,
    service: v.service,
    quote: v.quote,
    status: v.status,
    deadline: v.deadline,
    backupVendor: v.backup_vendor,
    backupPhone: v.backup_phone,
    contactPerson: v.contact_person,
    phone: v.phone,
    email: v.email,
    draftSubject: v.draft_subject,
    draftBody: v.draft_body,
    lastSentAt: v.last_sent_at,
  }));
}

export function createVendor(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: {
    name: string;
    service: string;
    quote: number;
    status: VendorStatus;
    deadline: string;
    backupVendor: string;
    backupPhone: string;
    contactPerson: string;
    phone: string;
    email: string;
    draftSubject: string;
    draftBody: string;
  }
) {
  requireOrganiser(db, userId, festId);
  if (!input.name.trim()) {
    throw new HttpError(400, 'Vendor name is required.', 'VALIDATION_ERROR');
  }
  const id = `v-${crypto.randomUUID()}`;
  withImmediateTransaction(db, () => {
    db.prepare(
      `INSERT INTO vendors (
        id, fest_id, name, service, quote, status, deadline, backup_vendor,
        backup_phone, contact_person, phone, email, draft_subject, draft_body
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      festId,
      input.name.trim(),
      input.service.trim(),
      Math.max(0, Math.round(input.quote)),
      input.status,
      input.deadline,
      input.backupVendor,
      input.backupPhone,
      input.contactPerson,
      input.phone,
      input.email,
      input.draftSubject,
      input.draftBody
    );
  });
  return listVendorsForOrganiser(db, userId, festId);
}

export function updateVendorDraft(
  db: DatabaseSync,
  userId: string,
  festId: string,
  vendorId: string,
  draftSubject: string,
  draftBody: string
) {
  requireOrganiser(db, userId, festId);
  withImmediateTransaction(db, () => {
    const info = db
      .prepare('UPDATE vendors SET draft_subject = ?, draft_body = ? WHERE id = ? AND fest_id = ?')
      .run(draftSubject, draftBody, vendorId, festId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Vendor not found.', 'NOT_FOUND');
    }
  });
  return listVendorsForOrganiser(db, userId, festId);
}

export function sendVendorRequest(
  db: DatabaseSync,
  userId: string,
  festId: string,
  vendorId: string
) {
  requireOrganiser(db, userId, festId);
  const sentAt = new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  withImmediateTransaction(db, () => {
    const existing = queryOne<{ status: VendorStatus }>(
      db.prepare('SELECT status FROM vendors WHERE id = ? AND fest_id = ?'),
      vendorId,
      festId
    );
    if (!existing) {
      throw new HttpError(404, 'Vendor not found.', 'NOT_FOUND');
    }
    const nextStatus: VendorStatus =
      existing.status === 'Paid' || existing.status === 'Confirmed' ? existing.status : 'Quoted';
    db.prepare('UPDATE vendors SET status = ?, last_sent_at = ? WHERE id = ? AND fest_id = ?').run(
      nextStatus,
      sentAt,
      vendorId,
      festId
    );
  });
  return listVendorsForOrganiser(db, userId, festId);
}

export function updateVendorStatus(
  db: DatabaseSync,
  userId: string,
  festId: string,
  vendorId: string,
  status: VendorStatus
) {
  requireOrganiser(db, userId, festId);
  const allowed: VendorStatus[] = ['Pending', 'Quoted', 'Confirmed', 'Overdue', 'Paid', 'Partial'];
  if (!allowed.includes(status)) {
    throw new HttpError(400, 'Invalid vendor status.', 'VALIDATION_ERROR');
  }
  withImmediateTransaction(db, () => {
    const info = db
      .prepare('UPDATE vendors SET status = ? WHERE id = ? AND fest_id = ?')
      .run(status, vendorId, festId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Vendor not found.', 'NOT_FOUND');
    }
  });
  return listVendorsForOrganiser(db, userId, festId);
}

// Risks
export function listRisksForOrganiser(db: DatabaseSync, userId: string, festId: string) {
  requireOrganiser(db, userId, festId);
  return queryAll<{
    id: string;
    title: string;
    likelihood: number;
    impact: number;
    score: number;
    owner: string;
    warning_sign: string;
    action_plan: string;
    status: RiskStatus;
  }>(db.prepare('SELECT * FROM risks WHERE fest_id = ? ORDER BY score DESC, id ASC'), festId).map(
    (r) => ({
      id: r.id,
      title: r.title,
      likelihood: r.likelihood,
      impact: r.impact,
      score: r.score,
      owner: r.owner,
      warningSign: r.warning_sign,
      actionPlan: r.action_plan,
      status: r.status,
    })
  );
}

export function createRisk(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: {
    title: string;
    likelihood: number;
    impact: number;
    owner: string;
    warningSign: string;
    actionPlan: string;
    status: RiskStatus;
  }
) {
  requireOrganiser(db, userId, festId);
  if (!input.title.trim()) {
    throw new HttpError(400, 'Risk title is required.', 'VALIDATION_ERROR');
  }
  if (input.likelihood < 1 || input.likelihood > 5 || input.impact < 1 || input.impact > 5) {
    throw new HttpError(400, 'Likelihood and impact must be between 1 and 5.', 'VALIDATION_ERROR');
  }
  const id = `r-${crypto.randomUUID()}`;
  withImmediateTransaction(db, () => {
    db.prepare(
      `INSERT INTO risks (id, fest_id, title, likelihood, impact, owner, warning_sign, action_plan, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      festId,
      input.title.trim(),
      Math.round(input.likelihood),
      Math.round(input.impact),
      input.owner,
      input.warningSign,
      input.actionPlan,
      input.status
    );
  });
  return listRisksForOrganiser(db, userId, festId);
}

export function updateRiskStatus(
  db: DatabaseSync,
  userId: string,
  festId: string,
  riskId: string,
  status: RiskStatus
) {
  requireOrganiser(db, userId, festId);
  if (status !== 'Open' && status !== 'Watch' && status !== 'Mitigated') {
    throw new HttpError(400, 'Invalid risk status.', 'VALIDATION_ERROR');
  }
  withImmediateTransaction(db, () => {
    const info = db
      .prepare('UPDATE risks SET status = ? WHERE id = ? AND fest_id = ?')
      .run(status, riskId, festId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Risk not found.', 'NOT_FOUND');
    }
  });
  return listRisksForOrganiser(db, userId, festId);
}

// Sponsors
export type SponsorStatus = 'Received' | 'Partial' | 'Promised' | 'Withdrawn';

export function listSponsorsForOrganiser(db: DatabaseSync, userId: string, festId: string) {
  requireOrganiser(db, userId, festId);
  return queryAll<{
    id: string;
    name: string;
    tier: string;
    promised: number;
    received: number;
    due_date: string;
    status: SponsorStatus;
  }>(db.prepare('SELECT * FROM sponsors WHERE fest_id = ? ORDER BY id ASC'), festId).map((s) => ({
    id: s.id,
    name: s.name,
    tier: s.tier,
    promised: s.promised,
    received: s.received,
    dueDate: s.due_date,
    status: s.status,
  }));
}

export function updateSponsorReceived(
  db: DatabaseSync,
  userId: string,
  festId: string,
  sponsorId: string,
  received: number
) {
  requireOrganiser(db, userId, festId);
  if (!Number.isFinite(received) || received < 0) {
    throw new HttpError(400, 'Received amount must be non-negative.', 'VALIDATION_ERROR');
  }
  withImmediateTransaction(db, () => {
    const existing = queryOne<{ promised: number; status: SponsorStatus }>(
      db.prepare('SELECT promised, status FROM sponsors WHERE id = ? AND fest_id = ?'),
      sponsorId,
      festId
    );
    if (!existing) {
      throw new HttpError(404, 'Sponsor not found.', 'NOT_FOUND');
    }
    const clean = Math.round(received);
    const nextStatus: SponsorStatus =
      existing.status === 'Withdrawn'
        ? 'Withdrawn'
        : clean >= existing.promised
        ? 'Received'
        : clean > 0
        ? 'Partial'
        : 'Promised';
    db.prepare('UPDATE sponsors SET received = ?, status = ? WHERE id = ? AND fest_id = ?').run(
      clean,
      nextStatus,
      sponsorId,
      festId
    );
  });
  return listSponsorsForOrganiser(db, userId, festId);
}

export function markSponsorWithdrawn(
  db: DatabaseSync,
  userId: string,
  festId: string,
  sponsorId: string
) {
  requireOrganiser(db, userId, festId);
  withImmediateTransaction(db, () => {
    const info = db
      .prepare("UPDATE sponsors SET status = 'Withdrawn' WHERE id = ? AND fest_id = ?")
      .run(sponsorId, festId);
    if (info.changes === 0) {
      throw new HttpError(404, 'Sponsor not found.', 'NOT_FOUND');
    }
  });
  return listSponsorsForOrganiser(db, userId, festId);
}

export function updateBudgetAllocations(
  db: DatabaseSync,
  userId: string,
  festId: string,
  input: {
    plan?: BudgetPlanTier;
    totalBudget?: number;
    updates: Array<{ id?: string; category?: string; amount: number }>;
  }
): DbBudgetSummary {
  requireOrganiser(db, userId, festId);

  withImmediateTransaction(db, () => {
    const fest = queryOne<{ active_plan: BudgetPlanTier }>(
      db.prepare('SELECT active_plan FROM fests WHERE id = ?'),
      festId
    );
    if (!fest) {
      throw new HttpError(404, 'Fest not found.', 'NOT_FOUND');
    }

    const tier = input.plan ?? fest.active_plan;
    if (tier !== 'save' && tier !== 'balanced' && tier !== 'big') {
      throw new HttpError(400, 'Invalid budget plan tier.', 'VALIDATION_ERROR');
    }

    const planRow = queryOne<{ id: string }>(
      db.prepare('SELECT id FROM budget_plans WHERE fest_id = ? AND tier = ?'),
      festId,
      tier
    );
    if (!planRow) {
      throw new HttpError(404, 'Budget plan not found.', 'NOT_FOUND');
    }

    const items = queryAll<{ id: string; category: string }>(
      db.prepare('SELECT id, category FROM budget_items WHERE fest_id = ?'),
      festId
    );

    const upsertAlloc = db.prepare(
      `INSERT INTO budget_plan_allocations (id, fest_id, budget_plan_id, budget_item_id, amount)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (budget_plan_id, budget_item_id) DO UPDATE SET amount = excluded.amount`
    );

    for (const upd of input.updates) {
      if (!Number.isFinite(upd.amount) || upd.amount < 0) {
        throw new HttpError(400, 'Allocation amount must be non-negative.', 'VALIDATION_ERROR');
      }
      const target = items.find((it) => {
        if (upd.id && it.id === upd.id) return true;
        if (upd.category && it.category.toLowerCase() === upd.category.trim().toLowerCase()) {
          return true;
        }
        return false;
      });
      if (target) {
        upsertAlloc.run(
          `${planRow.id}-${target.id}`,
          festId,
          planRow.id,
          target.id,
          Math.round(upd.amount)
        );
      }
    }

    if (input.plan) {
      db.prepare('UPDATE fests SET active_plan = ? WHERE id = ?').run(tier, festId);
    }

    if (input.totalBudget !== undefined && Number.isFinite(input.totalBudget) && input.totalBudget > 0) {
      db.prepare('UPDATE fest_budget_settings SET total_budget = ? WHERE fest_id = ?').run(
        Math.round(input.totalBudget),
        festId
      );
    } else {
      const sumRow = queryOne<{ total: number }>(
        db.prepare(
          'SELECT COALESCE(SUM(amount), 0) AS total FROM budget_plan_allocations WHERE fest_id = ? AND budget_plan_id = ?'
        ),
        festId,
        planRow.id
      );
      if (sumRow && sumRow.total > 0) {
        db.prepare('UPDATE fest_budget_settings SET total_budget = ? WHERE fest_id = ?').run(
          sumRow.total,
          festId
        );
      }
    }
  });

  return getBudgetForOrganiser(db, userId, festId);
}

export function replaceVendor(
  db: DatabaseSync,
  userId: string,
  festId: string,
  vendorId: string,
  input: { name?: string; quote?: number; status?: VendorStatus }
) {
  requireOrganiser(db, userId, festId);
  const allowed: VendorStatus[] = ['Pending', 'Quoted', 'Confirmed', 'Overdue', 'Paid', 'Partial'];
  if (input.status !== undefined && !allowed.includes(input.status)) {
    throw new HttpError(400, 'Invalid vendor status.', 'VALIDATION_ERROR');
  }

  withImmediateTransaction(db, () => {
    const existing = queryOne<{
      id: string;
      name: string;
      quote: number;
      status: VendorStatus;
    }>(
      db.prepare('SELECT id, name, quote, status FROM vendors WHERE id = ? AND fest_id = ?'),
      vendorId,
      festId
    );
    if (!existing) {
      throw new HttpError(404, 'Vendor not found.', 'NOT_FOUND');
    }

    const nextName = input.name !== undefined && input.name.trim() ? input.name.trim() : existing.name;
    const nextQuote =
      input.quote !== undefined && Number.isFinite(input.quote) && input.quote >= 0
        ? Math.round(input.quote)
        : existing.quote;
    const nextStatus = input.status ?? existing.status;

    db.prepare('UPDATE vendors SET name = ?, quote = ?, status = ? WHERE id = ? AND fest_id = ?').run(
      nextName,
      nextQuote,
      nextStatus,
      vendorId,
      festId
    );
  });

  return listVendorsForOrganiser(db, userId, festId);
}
