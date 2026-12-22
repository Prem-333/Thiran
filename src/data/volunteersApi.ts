import type { IncidentReport, ScheduleDay, VenueType } from '../types/fest';
import { apiRequest } from './apiClient';

export type AssignmentStatus = 'Confirmed' | 'Pending' | 'Replacement requested';

export interface ApiShiftView {
  id: string;
  festId: string;
  day: ScheduleDay;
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

export interface ApiTeamLead {
  id: string;
  name: string;
  area: string;
  phone: string;
}

export interface ApiVolunteerRow {
  id: string;
  userId: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  year: string | null;
  preferredRole: string | null;
  isSpare: boolean;
  hoursUsed: number;
}

export interface OrganiserVolunteersResponse {
  shifts: ApiShiftView[];
  teamLeads: ApiTeamLead[];
  volunteers: ApiVolunteerRow[];
}

export interface VolunteerPortalShift {
  assignmentId: string;
  shiftId: string;
  day: ScheduleDay;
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
    type: VenueType;
    x: number;
    y: number;
    w: number;
    h: number;
  }>;
  shifts: VolunteerPortalShift[];
}

export function fetchOrganiserVolunteersApi(
  festId: string,
  day?: ScheduleDay
): Promise<OrganiserVolunteersResponse> {
  const qs = day !== undefined ? `?day=${day}` : '';
  return apiRequest<OrganiserVolunteersResponse>(`/api/fests/${festId}/volunteers${qs}`, {
    method: 'GET',
  });
}

export function createShiftApi(
  festId: string,
  input: {
    day: ScheduleDay;
    role: string;
    venueId?: string | null;
    venueLabel: string;
    timeRange: string;
    hours: number;
    requiredCount: number;
    teamLeadId: string;
  }
): Promise<OrganiserVolunteersResponse> {
  return apiRequest<OrganiserVolunteersResponse>(`/api/fests/${festId}/shifts`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function assignVolunteerToShiftApi(
  festId: string,
  shiftId: string,
  volunteerId: string
): Promise<{ assignmentId: string }> {
  return apiRequest<{ assignmentId: string }>(
    `/api/fests/${festId}/shifts/${shiftId}/assign`,
    {
      method: 'POST',
      body: JSON.stringify({ volunteerId }),
    }
  );
}

export function unassignVolunteerFromShiftApi(
  festId: string,
  shiftId: string,
  volunteerId: string
): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>(
    `/api/fests/${festId}/shifts/${shiftId}/assign/${volunteerId}`,
    {
      method: 'DELETE',
    }
  );
}

export function createVolunteerApi(
  festId: string,
  input: {
    name: string;
    year?: string;
    preferredRole?: string;
    phone?: string;
    isSpare?: boolean;
  }
): Promise<{ volunteer: { id: string; name: string } }> {
  return apiRequest<{ volunteer: { id: string; name: string } }>(
    `/api/fests/${festId}/volunteers`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}

export function createTeamLeadApi(
  festId: string,
  input: { name: string; area: string; phone: string }
): Promise<{ teamLead: ApiTeamLead }> {
  return apiRequest<{ teamLead: ApiTeamLead }>(`/api/fests/${festId}/team-leads`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function linkVolunteerAccountApi(
  festId: string,
  volunteerId: string,
  input: { email: string; password?: string }
): Promise<{ volunteer: { id: string; user_id: string | null; email: string | null } }> {
  return apiRequest<{ volunteer: { id: string; user_id: string | null; email: string | null } }>(
    `/api/fests/${festId}/volunteers/${volunteerId}/link-account`,
    {
      method: 'POST',
      body: JSON.stringify(input),
    }
  );
}

export function fetchVolunteerPortalApi(festId: string): Promise<VolunteerPortalPayload> {
  return apiRequest<VolunteerPortalPayload>(`/api/fests/${festId}/volunteer-portal`, {
    method: 'GET',
  });
}

export function markCannotAttendApi(
  festId: string,
  assignmentId: string,
  reason: string
): Promise<VolunteerPortalPayload> {
  return apiRequest<VolunteerPortalPayload>(
    `/api/fests/${festId}/volunteer-portal/assignments/${assignmentId}/cannot-attend`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  );
}

export function reinstateAssignmentApi(
  festId: string,
  assignmentId: string
): Promise<VolunteerPortalPayload> {
  return apiRequest<VolunteerPortalPayload>(
    `/api/fests/${festId}/volunteer-portal/assignments/${assignmentId}/reinstate`,
    {
      method: 'POST',
    }
  );
}

export function fetchIncidentsApi(
  festId: string
): Promise<{ incidents: IncidentReport[] }> {
  return apiRequest<{ incidents: IncidentReport[] }>(`/api/fests/${festId}/incidents`, {
    method: 'GET',
  });
}

export function reportIncidentApi(
  festId: string,
  input: {
    venue: string;
    category: IncidentReport['category'];
    note: string;
    reporter?: string;
  }
): Promise<{ incident: IncidentReport }> {
  return apiRequest<{ incident: IncidentReport }>(`/api/fests/${festId}/incidents`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function resolveIncidentApi(
  festId: string,
  incidentId: string
): Promise<{ incidents: IncidentReport[] }> {
  return apiRequest<{ incidents: IncidentReport[] }>(
    `/api/fests/${festId}/incidents/${incidentId}/resolve`,
    {
      method: 'PATCH',
    }
  );
}
