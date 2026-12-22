import type { ScheduleDay } from '../types/fest';
import { apiRequest } from './apiClient';

export interface ApiScheduleSlot {
  id: string;
  festId: string;
  venueId: string;
  day: ScheduleDay;
  title: string;
  kind: 'event' | 'setup';
  startHour: number;
  endHour: number;
  clash: boolean;
  clashReason: string | null;
}

export function fetchScheduleSlotsApi(
  festId: string,
  day?: ScheduleDay
): Promise<{ slots: ApiScheduleSlot[] }> {
  const qs = day !== undefined ? `?day=${day}` : '';
  return apiRequest<{ slots: ApiScheduleSlot[] }>(`/api/fests/${festId}/schedule${qs}`, {
    method: 'GET',
  });
}

export function createScheduleSlotApi(
  festId: string,
  input: {
    venueId: string;
    day: ScheduleDay;
    title: string;
    kind: 'event' | 'setup';
    startHour: number;
    endHour: number;
  }
): Promise<{ slot: ApiScheduleSlot; allDaySlots: ApiScheduleSlot[] }> {
  return apiRequest<{ slot: ApiScheduleSlot; allDaySlots: ApiScheduleSlot[] }>(
    `/api/fests/${festId}/schedule`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}

export function resolveScheduleSlotApi(
  festId: string,
  slotId: string,
  resolution: {
    venueId?: string;
    day?: ScheduleDay;
    startHour: number;
    endHour: number;
    title?: string;
  }
): Promise<{ slot: ApiScheduleSlot; allDaySlots: ApiScheduleSlot[] }> {
  return apiRequest<{ slot: ApiScheduleSlot; allDaySlots: ApiScheduleSlot[] }>(
    `/api/fests/${festId}/schedule/${slotId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(resolution),
    }
  );
}

export function deleteScheduleSlotApi(
  festId: string,
  slotId: string
): Promise<{ slots: ApiScheduleSlot[] }> {
  return apiRequest<{ slots: ApiScheduleSlot[] }>(
    `/api/fests/${festId}/schedule/${slotId}`,
    {
      method: 'DELETE',
    }
  );
}
