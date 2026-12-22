import type {
  BudgetLineItem,
  BudgetPlanId,
  PriorityKind,
  SponsorItem,
  WhatIfScenario,
} from '../types/fest';
import { apiRequest } from './apiClient';

export interface BudgetSummaryResponse {
  activePlan: BudgetPlanId;
  totalBudgetSetting: number;
  backupReserveTarget: number;
  reserveWarning: string | null;
  items: BudgetLineItem[];
}

export interface WhatIfStateResponse {
  activeScenarioId: string | null;
  decision: 'pending' | 'accepted' | 'rejected';
  scenarios: Array<WhatIfScenario & { slug?: string }>;
}

function normalizeBudgetSummary(res: BudgetSummaryResponse): BudgetSummaryResponse {
  return {
    ...res,
    items: res.items.map((it) => ({
      ...it,
      note: it.note ?? undefined,
    })),
  };
}

export async function fetchBudgetApi(festId: string): Promise<BudgetSummaryResponse> {
  const res = await apiRequest<BudgetSummaryResponse>(`/api/fests/${festId}/budget`, {
    method: 'GET',
  });
  return normalizeBudgetSummary(res);
}

export async function switchBudgetPlanApi(
  festId: string,
  plan: BudgetPlanId
): Promise<BudgetSummaryResponse> {
  const res = await apiRequest<BudgetSummaryResponse>(`/api/fests/${festId}/budget/plan`, {
    method: 'PATCH',
    body: JSON.stringify({ plan }),
  });
  return normalizeBudgetSummary(res);
}

export async function addBudgetItemApi(
  festId: string,
  input: {
    category: string;
    priority: PriorityKind;
    amount: number;
    paid: number;
    dueDate: string;
  }
): Promise<BudgetSummaryResponse> {
  const res = await apiRequest<BudgetSummaryResponse>(`/api/fests/${festId}/budget/items`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return normalizeBudgetSummary(res);
}

export async function updateBudgetPaidApi(
  festId: string,
  itemId: string,
  paid: number
): Promise<BudgetSummaryResponse> {
  const res = await apiRequest<BudgetSummaryResponse>(
    `/api/fests/${festId}/budget/items/${itemId}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ paid }),
    }
  );
  return normalizeBudgetSummary(res);
}

export async function updateBudgetAllocationsApi(
  festId: string,
  input: {
    plan?: BudgetPlanId;
    totalBudget?: number;
    updates: Array<{ id?: string; category?: string; amount: number }>;
  }
): Promise<BudgetSummaryResponse> {
  const res = await apiRequest<BudgetSummaryResponse>(
    `/api/fests/${festId}/budget/allocations`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    }
  );
  return normalizeBudgetSummary(res);
}

export function fetchSponsorsApi(festId: string): Promise<{ sponsors: SponsorItem[] }> {
  return apiRequest<{ sponsors: SponsorItem[] }>(`/api/fests/${festId}/sponsors`, {
    method: 'GET',
  });
}

export function updateSponsorReceivedApi(
  festId: string,
  sponsorId: string,
  received: number
): Promise<{ sponsors: SponsorItem[] }> {
  return apiRequest<{ sponsors: SponsorItem[] }>(
    `/api/fests/${festId}/sponsors/${sponsorId}/received`,
    {
      method: 'PATCH',
      body: JSON.stringify({ received }),
    }
  );
}

export function markSponsorWithdrawnApi(
  festId: string,
  sponsorId: string
): Promise<{ sponsors: SponsorItem[] }> {
  return apiRequest<{ sponsors: SponsorItem[] }>(
    `/api/fests/${festId}/sponsors/${sponsorId}/withdraw`,
    {
      method: 'POST',
    }
  );
}

export function fetchWhatIfApi(festId: string): Promise<WhatIfStateResponse> {
  return apiRequest<WhatIfStateResponse>(`/api/fests/${festId}/what-if`, { method: 'GET' });
}

export function selectWhatIfScenarioApi(
  festId: string,
  scenarioId: string
): Promise<WhatIfStateResponse> {
  return apiRequest<WhatIfStateResponse>(`/api/fests/${festId}/what-if/select`, {
    method: 'POST',
    body: JSON.stringify({ scenarioId }),
  });
}

export async function applyWhatIfScenarioApi(
  festId: string,
  scenarioId: string
): Promise<BudgetSummaryResponse> {
  const res = await apiRequest<BudgetSummaryResponse>(
    `/api/fests/${festId}/what-if/${scenarioId}/apply`,
    {
      method: 'POST',
    }
  );
  return normalizeBudgetSummary(res);
}

export function rejectWhatIfApi(festId: string): Promise<WhatIfStateResponse> {
  return apiRequest<WhatIfStateResponse>(`/api/fests/${festId}/what-if/reject`, {
    method: 'POST',
  });
}

export function resetWhatIfApi(festId: string): Promise<WhatIfStateResponse> {
  return apiRequest<WhatIfStateResponse>(`/api/fests/${festId}/what-if/reset`, {
    method: 'POST',
  });
}
