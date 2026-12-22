import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import type { DatabaseSync } from 'node:sqlite';
import { HttpError, listUserMemberships, requireAuth, requireOrganiser } from './auth/access.ts';
import { SESSION_COOKIE_NAME } from './auth/crypto.ts';
import {
  confirmPasswordReset,
  loginWithPassword,
  registerOrganiser,
  requestPasswordReset,
} from './services/authService.ts';
import {
  addBudgetItem,
  applyWhatIfScenario,
  approveApprovalItem,
  createRisk,
  createTask,
  createVendor,
  deleteTask,
  getBudgetForOrganiser,
  getWhatIfState,
  listRisksForOrganiser,
  listSponsorsForOrganiser,
  listTasksAndApprovals,
  listVendorsForOrganiser,
  markSponsorWithdrawn,
  replaceVendor,
  selectWhatIfScenario,
  sendVendorRequest,
  setWhatIfDecision,
  switchActiveBudgetPlan,
  toggleTaskDone,
  updateApprovalStatus,
  updateBudgetAllocations,
  updateBudgetPaid,
  updateRiskStatus,
  updateSponsorReceived,
  updateTask,
  updateVendorDraft,
  updateVendorStatus,
  type ApprovalStatus,
  type BudgetPlanTier,
  type RiskStatus,
  type TaskStatus,
  type VendorStatus,
} from './services/financeOpsService.ts';
import {
  createScheduleSlot,
  deleteScheduleSlot,
  listScheduleSlots,
  resolveScheduleSlot,
} from './services/scheduleService.ts';
import {
  createFest,
  createVenue,
  deleteVenue,
  getFestSetupBundle,
  listVenues,
  loadSampleVenues,
  reorderFestPriorities,
  resolveBlueprintFile,
  saveBlueprintRecord,
  updateFestDetails,
  updateVenue,
} from './services/setupService.ts';
import {
  assignVolunteerToShift,
  createShift,
  createTeamLead,
  createVolunteer,
  getVolunteerPortalData,
  linkVolunteerAccount,
  listIncidents,
  listOrganiserVolunteerData,
  markVolunteerCannotAttend,
  reinstateVolunteerAssignment,
  reportIncident,
  resolveIncident,
  unassignVolunteerFromShift,
  type IncidentCategory,
} from './services/volunteerService.ts';

export interface AppDependencies {
  db: DatabaseSync;
  sessionSecret: string;
  uploadDir: string;
}

function paramStr(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

function parseOptionalDay(raw: unknown): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new HttpError(400, 'Day query parameter must be a positive integer.', 'VALIDATION_ERROR');
  }
  return n;
}

function setSessionCookie(res: Response, token: string): void {
  const maxAge = 60 * 60 * 24 * 7;
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`
  );
}

const ALLOWED_BLUEPRINT_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'application/pdf',
]);

export function createApp(deps: AppDependencies) {
  fs.mkdirSync(deps.uploadDir, { recursive: true });
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  const upload = multer({
    storage: multer.diskStorage({
      destination: (req, _file, cb) => {
        const festId = paramStr(req.params.festId).replace(/[^a-zA-Z0-9_-]/g, '');
        const dir = path.join(deps.uploadDir, festId || 'misc');
        fs.mkdirSync(dir, { recursive: true });
        cb(null, dir);
      },
      filename: (_req, file, cb) => {
        const safeBase = path.basename(file.originalname).replace(/[^a-zA-Z0-9._-]/g, '_');
        cb(null, `${crypto.randomUUID()}-${safeBase}`);
      },
    }),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_BLUEPRINT_MIME.has(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new HttpError(400, 'Blueprint must be PNG, JPG, or PDF.', 'INVALID_FILE_TYPE'));
      }
    },
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    const row = deps.db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    res.json({ ok: row?.ok === 1 });
  });

  // =========================================================================
  // Auth
  // =========================================================================
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { email?: string; password?: string };
    const result = loginWithPassword(
      deps.db,
      String(body.email ?? ''),
      String(body.password ?? ''),
      deps.sessionSecret
    );
    setSessionCookie(res, result.token);
    res.json({ user: result.user, memberships: result.memberships });
  });

  app.post('/api/auth/signup', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { email?: string; fullName?: string; password?: string };
    const result = registerOrganiser(
      deps.db,
      {
        email: String(body.email ?? ''),
        fullName: String(body.fullName ?? ''),
        password: String(body.password ?? ''),
      },
      deps.sessionSecret
    );
    setSessionCookie(res, result.token);
    res.status(201).json({ user: result.user, memberships: result.memberships });
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.post('/api/auth/reset-request', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { email?: string };
    const out = requestPasswordReset(deps.db, String(body.email ?? ''));
    res.json(out);
  });

  app.post('/api/auth/reset-confirm', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { token?: string; newPassword?: string };
    confirmPasswordReset(deps.db, String(body.token ?? ''), String(body.newPassword ?? ''));
    res.json({ ok: true });
  });

  app.get('/api/me', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const memberships = listUserMemberships(deps.db, user.id);
    res.json({ user, memberships });
  });

  // =========================================================================
  // Fests, Setup, Unified Venues & Blueprints
  // =========================================================================
  app.post('/api/fests', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      name?: string;
      type?: string;
      startDate?: string;
      endDate?: string;
      expectedCrowd?: number;
      totalBudget?: number;
      backupReserveTarget?: number;
    };
    const bundle = createFest(deps.db, user.id, {
      name: String(body.name ?? ''),
      type: String(body.type ?? 'Cultural and tech fest'),
      startDate: String(body.startDate ?? ''),
      endDate: String(body.endDate ?? ''),
      expectedCrowd: Number(body.expectedCrowd ?? 0),
      totalBudget: Number(body.totalBudget ?? 0),
      backupReserveTarget: Number(body.backupReserveTarget ?? 0),
    });
    res.status(201).json(bundle);
  });

  app.get('/api/fests/:festId/setup', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json(getFestSetupBundle(deps.db, user.id, paramStr(req.params.festId)));
  });

  app.patch('/api/fests/:festId/details', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const updated = updateFestDetails(deps.db, user.id, paramStr(req.params.festId), {
      name: typeof body.name === 'string' ? body.name : undefined,
      type: typeof body.type === 'string' ? body.type : undefined,
      startDate: typeof body.startDate === 'string' ? body.startDate : undefined,
      endDate: typeof body.endDate === 'string' ? body.endDate : undefined,
      expectedCrowd: typeof body.expectedCrowd === 'number' ? body.expectedCrowd : undefined,
      totalBudget: typeof body.totalBudget === 'number' ? body.totalBudget : undefined,
      backupReserveTarget:
        typeof body.backupReserveTarget === 'number' ? body.backupReserveTarget : undefined,
    });
    res.json(updated);
  });

  app.put('/api/fests/:festId/priorities', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { orderedIds?: string[] };
    const priorities = reorderFestPriorities(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      Array.isArray(body.orderedIds) ? body.orderedIds : []
    );
    res.json({ priorities });
  });

  app.get('/api/fests/:festId/venues', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json({ venues: listVenues(deps.db, user.id, paramStr(req.params.festId)) });
  });

  app.post('/api/fests/:festId/venues/sample', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const venues = loadSampleVenues(deps.db, user.id, paramStr(req.params.festId));
    res.status(201).json({ venues });
  });

  app.post('/api/fests/:festId/venues', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      name?: string;
      type?: 'Indoor' | 'Outdoor';
      capacity?: number;
      exits?: number;
      powerPoints?: number;
      x?: number;
      y?: number;
      w?: number;
      h?: number;
    };
    const venue = createVenue(deps.db, user.id, paramStr(req.params.festId), {
      name: String(body.name ?? ''),
      type: body.type ?? 'Outdoor',
      capacity: Number(body.capacity ?? 0),
      exits: Number(body.exits ?? 1),
      powerPoints: Number(body.powerPoints ?? 0),
      x: body.x,
      y: body.y,
      w: body.w,
      h: body.h,
    });
    res.status(201).json({ venue });
  });

  app.patch('/api/fests/:festId/venues/:venueId', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      name?: string;
      type?: 'Indoor' | 'Outdoor';
      capacity?: number;
      exits?: number;
      powerPoints?: number;
      x?: number;
      y?: number;
      w?: number;
      h?: number;
      status?: 'Ready' | 'Setup' | 'Problem';
      problemNote?: string | null;
    };
    const venue = updateVenue(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.venueId),
      body
    );
    res.json({ venue });
  });

  app.delete('/api/fests/:festId/venues/:venueId', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    deleteVenue(deps.db, user.id, paramStr(req.params.festId), paramStr(req.params.venueId));
    res.json({ ok: true });
  });

  app.post(
    '/api/fests/:festId/blueprint',
    (req: Request, _res: Response, next: NextFunction) => {
      const user = requireAuth(req, deps.db, deps.sessionSecret);
      requireOrganiser(deps.db, user.id, paramStr(req.params.festId));
      next();
    },
    upload.single('file'),
    (req: Request, res: Response) => {
      const user = requireAuth(req, deps.db, deps.sessionSecret);
      const festId = paramStr(req.params.festId);
      if (!req.file) {
        throw new HttpError(400, 'Select a PNG, JPG, or PDF file to upload.', 'VALIDATION_ERROR');
      }
      const relativeKey = path.relative(deps.uploadDir, req.file.path);
      const saved = saveBlueprintRecord(
        deps.db,
        user.id,
        festId,
        deps.uploadDir,
        req.file.originalname,
        relativeKey
      );
      res.status(201).json(saved);
    }
  );

  app.get('/api/fests/:festId/blueprint', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const { filePath, fileName } = resolveBlueprintFile(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      deps.uploadDir
    );
    const safeHeaderName = path.basename(fileName).replace(/["\r\n]/g, '_');
    res.sendFile(filePath, {
      headers: { 'Content-Disposition': `inline; filename="${safeHeaderName}"` },
    });
  });

  // =========================================================================
  // Schedule
  // =========================================================================
  app.get('/api/fests/:festId/schedule', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const festId = paramStr(req.params.festId);
    const dayParam = parseOptionalDay(req.query.day);
    const slots = listScheduleSlots(deps.db, user.id, festId, dayParam);
    res.json({ slots });
  });

  app.post('/api/fests/:festId/schedule', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      venueId?: string;
      day?: number;
      title?: string;
      kind?: 'event' | 'setup';
      startHour?: number;
      endHour?: number;
    };
    const result = createScheduleSlot(deps.db, user.id, paramStr(req.params.festId), {
      venueId: String(body.venueId ?? ''),
      day: Number(body.day ?? 1),
      title: String(body.title ?? ''),
      kind: body.kind ?? 'event',
      startHour: Number(body.startHour ?? 0),
      endHour: Number(body.endHour ?? 0),
    });
    res.status(201).json(result);
  });

  app.patch('/api/fests/:festId/schedule/:slotId', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      venueId?: string;
      day?: number;
      startHour?: number;
      endHour?: number;
      title?: string;
    };
    const result = resolveScheduleSlot(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.slotId),
      {
        venueId: body.venueId,
        day: body.day,
        startHour: Number(body.startHour),
        endHour: Number(body.endHour),
        title: body.title,
      }
    );
    res.json(result);
  });

  app.delete('/api/fests/:festId/schedule/:slotId', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const slots = deleteScheduleSlot(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.slotId)
    );
    res.json({ slots });
  });

  // =========================================================================
  // Tasks & Approvals
  // =========================================================================
  app.get('/api/fests/:festId/tasks', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json(listTasksAndApprovals(deps.db, user.id, paramStr(req.params.festId)));
  });

  app.post('/api/fests/:festId/tasks', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      title?: string;
      area?: string;
      owner?: string;
      due?: string;
      status?: TaskStatus;
    };
    const tasks = createTask(deps.db, user.id, paramStr(req.params.festId), {
      title: String(body.title ?? ''),
      area: String(body.area ?? 'Logistics'),
      owner: String(body.owner ?? ''),
      due: String(body.due ?? 'Tomorrow'),
      status: body.status ?? 'Due today',
    });
    res.status(201).json({ tasks });
  });

  app.patch('/api/fests/:festId/tasks/:taskId/toggle', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const tasks = toggleTaskDone(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.taskId)
    );
    res.json({ tasks });
  });

  app.patch('/api/fests/:festId/tasks/:taskId', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as Partial<{
      title: string;
      area: string;
      owner: string;
      due: string;
      status: TaskStatus;
    }>;
    const tasks = updateTask(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.taskId),
      body
    );
    res.json({ tasks });
  });

  app.delete('/api/fests/:festId/tasks/:taskId', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const tasks = deleteTask(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.taskId)
    );
    res.json({ tasks });
  });

  app.post('/api/fests/:festId/approvals/:approvalId/approve', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const approvals = approveApprovalItem(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.approvalId)
    );
    res.json({ approvals });
  });

  app.patch('/api/fests/:festId/approvals/:approvalId/status', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { status?: ApprovalStatus };
    const approvals = updateApprovalStatus(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.approvalId),
      body.status as ApprovalStatus
    );
    res.json({ approvals });
  });

  // =========================================================================
  // Budget & What-If
  // =========================================================================
  app.get('/api/fests/:festId/budget', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json(getBudgetForOrganiser(deps.db, user.id, paramStr(req.params.festId)));
  });

  app.patch('/api/fests/:festId/budget/plan', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { plan?: BudgetPlanTier };
    res.json(
      switchActiveBudgetPlan(
        deps.db,
        user.id,
        paramStr(req.params.festId),
        body.plan as BudgetPlanTier
      )
    );
  });

  app.post('/api/fests/:festId/budget/items', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      category?: string;
      priority?: 'Must-have' | 'Optional';
      amount?: number;
      paid?: number;
      dueDate?: string;
    };
    const summary = addBudgetItem(deps.db, user.id, paramStr(req.params.festId), {
      category: String(body.category ?? ''),
      priority: body.priority ?? 'Optional',
      amount: Number(body.amount ?? 0),
      paid: Number(body.paid ?? 0),
      dueDate: String(body.dueDate ?? '—'),
    });
    res.status(201).json(summary);
  });

  app.patch('/api/fests/:festId/budget/items/:itemId', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { paid?: number };
    const summary = updateBudgetPaid(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.itemId),
      Number(body.paid ?? 0)
    );
    res.json(summary);
  });

  app.patch('/api/fests/:festId/budget/allocations', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      plan?: BudgetPlanTier;
      totalBudget?: number;
      updates?: Array<{ id?: string; category?: string; amount: number }>;
    };
    const summary = updateBudgetAllocations(deps.db, user.id, paramStr(req.params.festId), {
      plan: body.plan,
      totalBudget: body.totalBudget,
      updates: Array.isArray(body.updates) ? body.updates : [],
    });
    res.json(summary);
  });

  app.get('/api/fests/:festId/sponsors', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json({ sponsors: listSponsorsForOrganiser(deps.db, user.id, paramStr(req.params.festId)) });
  });

  app.patch('/api/fests/:festId/sponsors/:sponsorId/received', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { received?: number };
    const sponsors = updateSponsorReceived(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.sponsorId),
      Number(body.received ?? 0)
    );
    res.json({ sponsors });
  });

  app.post('/api/fests/:festId/sponsors/:sponsorId/withdraw', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const sponsors = markSponsorWithdrawn(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.sponsorId)
    );
    res.json({ sponsors });
  });

  app.get('/api/fests/:festId/what-if', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json(getWhatIfState(deps.db, user.id, paramStr(req.params.festId)));
  });

  app.post('/api/fests/:festId/what-if/select', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { scenarioId?: string };
    res.json(
      selectWhatIfScenario(deps.db, user.id, paramStr(req.params.festId), String(body.scenarioId ?? ''))
    );
  });

  app.post('/api/fests/:festId/what-if/:scenarioId/apply', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json(
      applyWhatIfScenario(
        deps.db,
        user.id,
        paramStr(req.params.festId),
        paramStr(req.params.scenarioId)
      )
    );
  });

  app.post('/api/fests/:festId/what-if/reject', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json(setWhatIfDecision(deps.db, user.id, paramStr(req.params.festId), 'rejected'));
  });

  app.post('/api/fests/:festId/what-if/reset', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json(setWhatIfDecision(deps.db, user.id, paramStr(req.params.festId), 'pending'));
  });

  // =========================================================================
  // Vendors & Risks
  // =========================================================================
  app.get('/api/fests/:festId/vendors', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json({ vendors: listVendorsForOrganiser(deps.db, user.id, paramStr(req.params.festId)) });
  });

  app.post('/api/fests/:festId/vendors', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      name?: string;
      service?: string;
      quote?: number;
      status?: VendorStatus;
      deadline?: string;
      backupVendor?: string;
      backupPhone?: string;
      contactPerson?: string;
      phone?: string;
      email?: string;
      draftSubject?: string;
      draftBody?: string;
    };
    const vendors = createVendor(deps.db, user.id, paramStr(req.params.festId), {
      name: String(body.name ?? ''),
      service: String(body.service ?? ''),
      quote: Number(body.quote ?? 0),
      status: body.status ?? 'Pending',
      deadline: String(body.deadline ?? ''),
      backupVendor: String(body.backupVendor ?? ''),
      backupPhone: String(body.backupPhone ?? ''),
      contactPerson: String(body.contactPerson ?? ''),
      phone: String(body.phone ?? ''),
      email: String(body.email ?? ''),
      draftSubject: String(body.draftSubject ?? ''),
      draftBody: String(body.draftBody ?? ''),
    });
    res.status(201).json({ vendors });
  });

  app.patch('/api/fests/:festId/vendors/:vendorId/draft', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { draftSubject?: string; draftBody?: string };
    const vendors = updateVendorDraft(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.vendorId),
      String(body.draftSubject ?? ''),
      String(body.draftBody ?? '')
    );
    res.json({ vendors });
  });

  app.post('/api/fests/:festId/vendors/:vendorId/send', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const vendors = sendVendorRequest(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.vendorId)
    );
    res.json({ vendors });
  });

  app.patch('/api/fests/:festId/vendors/:vendorId/status', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { status?: VendorStatus };
    const vendors = updateVendorStatus(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.vendorId),
      body.status as VendorStatus
    );
    res.json({ vendors });
  });

  app.patch('/api/fests/:festId/vendors/:vendorId', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      name?: string;
      quote?: number;
      status?: VendorStatus;
    };
    const vendors = replaceVendor(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.vendorId),
      body
    );
    res.json({ vendors });
  });

  app.get('/api/fests/:festId/risks', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json({ risks: listRisksForOrganiser(deps.db, user.id, paramStr(req.params.festId)) });
  });

  app.post('/api/fests/:festId/risks', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      title?: string;
      likelihood?: number;
      impact?: number;
      owner?: string;
      warningSign?: string;
      actionPlan?: string;
      status?: RiskStatus;
    };
    const risks = createRisk(deps.db, user.id, paramStr(req.params.festId), {
      title: String(body.title ?? ''),
      likelihood: Number(body.likelihood ?? 3),
      impact: Number(body.impact ?? 3),
      owner: String(body.owner ?? ''),
      warningSign: String(body.warningSign ?? ''),
      actionPlan: String(body.actionPlan ?? ''),
      status: body.status ?? 'Watch',
    });
    res.status(201).json({ risks });
  });

  app.patch('/api/fests/:festId/risks/:riskId/status', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { status?: RiskStatus };
    const risks = updateRiskStatus(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.riskId),
      body.status as RiskStatus
    );
    res.json({ risks });
  });

  // =========================================================================
  // Volunteers (Organiser & Scoped Volunteer Portal)
  // =========================================================================
  app.get('/api/fests/:festId/volunteers', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const festId = paramStr(req.params.festId);
    const dayParam = parseOptionalDay(req.query.day);
    res.json(listOrganiserVolunteerData(deps.db, user.id, festId, dayParam));
  });

  app.post('/api/fests/:festId/shifts', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      day?: number;
      role?: string;
      venueId?: string | null;
      venueLabel?: string;
      timeRange?: string;
      hours?: number;
      requiredCount?: number;
      teamLeadId?: string;
    };
    const data = createShift(deps.db, user.id, paramStr(req.params.festId), {
      day: Number(body.day ?? 1),
      role: String(body.role ?? ''),
      venueId: body.venueId ?? null,
      venueLabel: String(body.venueLabel ?? ''),
      timeRange: String(body.timeRange ?? ''),
      hours: Number(body.hours ?? 1),
      requiredCount: Number(body.requiredCount ?? 1),
      teamLeadId: String(body.teamLeadId ?? ''),
    });
    res.status(201).json(data);
  });

  app.post('/api/fests/:festId/shifts/:shiftId/assign', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const festId = paramStr(req.params.festId);
    const shiftId = paramStr(req.params.shiftId);
    const body = (req.body ?? {}) as { volunteerId?: string };
    if (!body.volunteerId) {
      throw new HttpError(400, 'volunteerId is required.', 'VALIDATION_ERROR');
    }
    const result = assignVolunteerToShift(deps.db, user.id, festId, body.volunteerId, shiftId);
    res.status(201).json(result);
  });

  app.delete('/api/fests/:festId/shifts/:shiftId/assign/:volunteerId', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    unassignVolunteerFromShift(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.shiftId),
      paramStr(req.params.volunteerId)
    );
    res.json({ ok: true });
  });

  app.post('/api/fests/:festId/volunteers', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      name?: string;
      year?: string;
      preferredRole?: string;
      phone?: string;
      isSpare?: boolean;
    };
    const created = createVolunteer(deps.db, user.id, paramStr(req.params.festId), {
      name: String(body.name ?? ''),
      year: body.year,
      preferredRole: body.preferredRole,
      phone: body.phone,
      isSpare: body.isSpare,
    });
    res.status(201).json({ volunteer: created });
  });

  app.post('/api/fests/:festId/team-leads', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { name?: string; area?: string; phone?: string };
    const teamLead = createTeamLead(deps.db, user.id, paramStr(req.params.festId), {
      name: String(body.name ?? ''),
      area: String(body.area ?? ''),
      phone: String(body.phone ?? ''),
    });
    res.status(201).json({ teamLead });
  });

  app.post('/api/fests/:festId/volunteers/:volunteerId/link-account', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as { email?: string; password?: string };
    const updated = linkVolunteerAccount(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.volunteerId),
      { email: String(body.email ?? ''), password: body.password }
    );
    res.json({ volunteer: updated });
  });

  app.get('/api/fests/:festId/volunteer-portal', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json(getVolunteerPortalData(deps.db, user.id, paramStr(req.params.festId)));
  });

  app.post(
    '/api/fests/:festId/volunteer-portal/assignments/:assignmentId/cannot-attend',
    (req: Request, res: Response) => {
      const user = requireAuth(req, deps.db, deps.sessionSecret);
      const festId = paramStr(req.params.festId);
      const body = (req.body ?? {}) as { reason?: string };
      markVolunteerCannotAttend(
        deps.db,
        user.id,
        festId,
        paramStr(req.params.assignmentId),
        String(body.reason ?? '')
      );
      res.json(getVolunteerPortalData(deps.db, user.id, festId));
    }
  );

  app.post(
    '/api/fests/:festId/volunteer-portal/assignments/:assignmentId/reinstate',
    (req: Request, res: Response) => {
      const user = requireAuth(req, deps.db, deps.sessionSecret);
      const festId = paramStr(req.params.festId);
      reinstateVolunteerAssignment(deps.db, user.id, festId, paramStr(req.params.assignmentId));
      res.json(getVolunteerPortalData(deps.db, user.id, festId));
    }
  );

  // =========================================================================
  // Incidents (Report by Volunteer or Organiser; View & Resolve by Organiser)
  // =========================================================================
  app.get('/api/fests/:festId/incidents', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    res.json({ incidents: listIncidents(deps.db, user.id, paramStr(req.params.festId)) });
  });

  app.post('/api/fests/:festId/incidents', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const body = (req.body ?? {}) as {
      venue?: string;
      category?: IncidentCategory;
      note?: string;
      reporter?: string;
    };
    const incident = reportIncident(deps.db, user.id, paramStr(req.params.festId), {
      venue: String(body.venue ?? ''),
      category: (body.category ?? 'Crowd queue') as IncidentCategory,
      note: String(body.note ?? ''),
      reporter: body.reporter,
    });
    res.status(201).json({ incident });
  });

  app.patch('/api/fests/:festId/incidents/:incidentId/resolve', (req: Request, res: Response) => {
    const user = requireAuth(req, deps.db, deps.sessionSecret);
    const incidents = resolveIncident(
      deps.db,
      user.id,
      paramStr(req.params.festId),
      paramStr(req.params.incidentId)
    );
    res.json({ incidents });
  });

  // =========================================================================
  // Error Middleware
  // =========================================================================
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.status).json({ error: err.message, code: err.code });
      return;
    }
    if (err instanceof multer.MulterError) {
      res.status(400).json({ error: err.message, code: 'UPLOAD_ERROR' });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request body.', code: 'INVALID_JSON' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
