import type { BudgetPlanId, VenueStatus, VenueType } from '../types/fest';
import { apiRequest } from './apiClient';

export interface ApiVenue {
  id: string;
  festId: string;
  slug: string | null;
  name: string;
  type: VenueType;
  capacity: number;
  exits: number;
  exitsDetail: string | null;
  powerPoints: number;
  powerPointsDetail: string | null;
  x: number;
  y: number;
  w: number;
  h: number;
  status: VenueStatus;
  problemNote: string | null;
  teamLeadName: string | null;
  teamLeadPhone: string | null;
}

export interface ApiPriorityItem {
  id: string;
  slug: string;
  label: string;
  description: string;
  rank: number;
}

export interface FestSetupBundle {
  festDetails: {
    id: string;
    name: string;
    type: string;
    startDate: string;
    endDate: string;
    expectedCrowd: number;
    totalBudget: number;
    backupReserveTarget: number;
    reserveBelowFloor: boolean;
    minReserve: number;
  };
  setupDraftSavedAt: string | null;
  blueprintFileName: string | null;
  hasBlueprintFile: boolean;
  activePlan: BudgetPlanId;
  priorities: ApiPriorityItem[];
  venues: ApiVenue[];
}

export interface CreateFestInput {
  name: string;
  type: string;
  startDate: string;
  endDate: string;
  expectedCrowd: number;
  totalBudget: number;
  backupReserveTarget: number;
}

export function fetchFestSetup(festId: string): Promise<FestSetupBundle> {
  return apiRequest<FestSetupBundle>(`/api/fests/${festId}/setup`, { method: 'GET' });
}

export function createFestApi(input: CreateFestInput): Promise<FestSetupBundle> {
  return apiRequest<FestSetupBundle>('/api/fests', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateFestDetailsApi(
  festId: string,
  patch: Partial<CreateFestInput>
): Promise<FestSetupBundle> {
  return apiRequest<FestSetupBundle>(`/api/fests/${festId}/details`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function reorderPrioritiesApi(
  festId: string,
  orderedIds: string[]
): Promise<{ priorities: ApiPriorityItem[] }> {
  return apiRequest<{ priorities: ApiPriorityItem[] }>(`/api/fests/${festId}/priorities`, {
    method: 'PUT',
    body: JSON.stringify({ orderedIds }),
  });
}

export function fetchVenuesApi(festId: string): Promise<{ venues: ApiVenue[] }> {
  return apiRequest<{ venues: ApiVenue[] }>(`/api/fests/${festId}/venues`, {
    method: 'GET',
  });
}

export function createVenueApi(
  festId: string,
  input: {
    name: string;
    type: VenueType;
    capacity: number;
    exits: number;
    powerPoints: number;
    x?: number;
    y?: number;
    w?: number;
    h?: number;
  }
): Promise<{ venue: ApiVenue }> {
  return apiRequest<{ venue: ApiVenue }>(`/api/fests/${festId}/venues`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateVenueApi(
  festId: string,
  venueId: string,
  patch: Partial<{
    name: string;
    type: VenueType;
    capacity: number;
    exits: number;
    powerPoints: number;
    x: number;
    y: number;
    w: number;
    h: number;
    status: VenueStatus;
    problemNote: string | null;
  }>
): Promise<{ venue: ApiVenue }> {
  return apiRequest<{ venue: ApiVenue }>(`/api/fests/${festId}/venues/${venueId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteVenueApi(festId: string, venueId: string): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(`/api/fests/${festId}/venues/${venueId}`, {
    method: 'DELETE',
  });
}

export function loadSampleVenuesApi(festId: string): Promise<{ venues: ApiVenue[] }> {
  return apiRequest<{ venues: ApiVenue[] }>(`/api/fests/${festId}/venues/sample`, {
    method: 'POST',
  });
}

export function uploadBlueprintApi(
  festId: string,
  file: File
): Promise<{ blueprintFileName: string; hasBlueprintFile: boolean }> {
  const formData = new FormData();
  formData.append('file', file);
  return apiRequest<{ blueprintFileName: string; hasBlueprintFile: boolean }>(
    `/api/fests/${festId}/blueprint`,
    {
      method: 'POST',
      body: formData,
    }
  );
}

export function getBlueprintDownloadUrl(festId: string, version?: number): string {
  const q = version ? `?v=${version}` : '';
  return `/api/fests/${festId}/blueprint${q}`;
}
