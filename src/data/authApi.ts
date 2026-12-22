import { apiRequest } from './apiClient';

export type MemberRole = 'organiser' | 'volunteer';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
}

export interface FestMembership {
  festId: string;
  userId: string;
  role: MemberRole;
  festName: string;
}

export interface AuthSessionResponse {
  user: AuthUser;
  memberships: FestMembership[];
}

export function fetchCurrentSession(): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/me', { method: 'GET' });
}

export function loginWithEmail(email: string, password: string): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password }),
  });
}

export function signupOrganiser(
  email: string,
  fullName: string,
  password: string
): Promise<AuthSessionResponse> {
  return apiRequest<AuthSessionResponse>('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ email, fullName, password }),
  });
}

export function logoutSession(): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/auth/logout', {
    method: 'POST',
  });
}

export function requestPasswordReset(
  email: string
): Promise<{ sent: true; devResetToken?: string }> {
  return apiRequest<{ sent: true; devResetToken?: string }>('/api/auth/reset-request', {
    method: 'POST',
    body: JSON.stringify({ email }),
  });
}

export function confirmPasswordReset(
  token: string,
  newPassword: string
): Promise<{ ok: boolean }> {
  return apiRequest<{ ok: boolean }>('/api/auth/reset-confirm', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
}
