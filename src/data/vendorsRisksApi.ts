import type { RiskItem, RiskStatus, VendorItem, VendorStatus } from '../types/fest';
import { apiRequest } from './apiClient';

function normalizeVendors(list: VendorItem[]): VendorItem[] {
  return list.map((v) => ({
    ...v,
    lastSentAt: v.lastSentAt ?? undefined,
  }));
}

export async function fetchVendorsApi(festId: string): Promise<{ vendors: VendorItem[] }> {
  const res = await apiRequest<{ vendors: VendorItem[] }>(`/api/fests/${festId}/vendors`, {
    method: 'GET',
  });
  return { vendors: normalizeVendors(res.vendors) };
}

export async function createVendorApi(
  festId: string,
  input: Omit<VendorItem, 'id' | 'lastSentAt'>
): Promise<{ vendors: VendorItem[] }> {
  const res = await apiRequest<{ vendors: VendorItem[] }>(`/api/fests/${festId}/vendors`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return { vendors: normalizeVendors(res.vendors) };
}

export async function updateVendorDraftApi(
  festId: string,
  vendorId: string,
  draftSubject: string,
  draftBody: string
): Promise<{ vendors: VendorItem[] }> {
  const res = await apiRequest<{ vendors: VendorItem[] }>(
    `/api/fests/${festId}/vendors/${vendorId}/draft`,
    {
      method: 'PATCH',
      body: JSON.stringify({ draftSubject, draftBody }),
    }
  );
  return { vendors: normalizeVendors(res.vendors) };
}

export async function sendVendorRequestApi(
  festId: string,
  vendorId: string
): Promise<{ vendors: VendorItem[] }> {
  const res = await apiRequest<{ vendors: VendorItem[] }>(
    `/api/fests/${festId}/vendors/${vendorId}/send`,
    {
      method: 'POST',
    }
  );
  return { vendors: normalizeVendors(res.vendors) };
}

export async function updateVendorStatusApi(
  festId: string,
  vendorId: string,
  status: VendorStatus
): Promise<{ vendors: VendorItem[] }> {
  const res = await apiRequest<{ vendors: VendorItem[] }>(
    `/api/fests/${festId}/vendors/${vendorId}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  );
  return { vendors: normalizeVendors(res.vendors) };
}

export async function replaceVendorApi(
  festId: string,
  vendorId: string,
  input: { name: string; quote: number; status?: VendorStatus }
): Promise<{ vendors: VendorItem[] }> {
  const res = await apiRequest<{ vendors: VendorItem[] }>(
    `/api/fests/${festId}/vendors/${vendorId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(input),
    }
  );
  return { vendors: normalizeVendors(res.vendors) };
}

export function fetchRisksApi(festId: string): Promise<{ risks: RiskItem[] }> {
  return apiRequest<{ risks: RiskItem[] }>(`/api/fests/${festId}/risks`, { method: 'GET' });
}

export function createRiskApi(
  festId: string,
  input: Omit<RiskItem, 'id'>
): Promise<{ risks: RiskItem[] }> {
  return apiRequest<{ risks: RiskItem[] }>(`/api/fests/${festId}/risks`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateRiskStatusApi(
  festId: string,
  riskId: string,
  status: RiskStatus
): Promise<{ risks: RiskItem[] }> {
  return apiRequest<{ risks: RiskItem[] }>(`/api/fests/${festId}/risks/${riskId}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}
