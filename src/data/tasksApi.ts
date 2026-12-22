import type { ApprovalItem, TaskItem } from '../types/fest';
import { apiRequest } from './apiClient';

export function fetchTasksAndApprovalsApi(
  festId: string
): Promise<{ tasks: TaskItem[]; approvals: ApprovalItem[] }> {
  return apiRequest<{ tasks: TaskItem[]; approvals: ApprovalItem[] }>(
    `/api/fests/${festId}/tasks`,
    { method: 'GET' }
  );
}

export function createTaskApi(
  festId: string,
  input: Omit<TaskItem, 'id'>
): Promise<{ tasks: TaskItem[] }> {
  return apiRequest<{ tasks: TaskItem[] }>(`/api/fests/${festId}/tasks`, {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateTaskApi(
  festId: string,
  taskId: string,
  patch: Partial<Omit<TaskItem, 'id'>>
): Promise<{ tasks: TaskItem[] }> {
  return apiRequest<{ tasks: TaskItem[] }>(`/api/fests/${festId}/tasks/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function toggleTaskDoneApi(
  festId: string,
  taskId: string
): Promise<{ tasks: TaskItem[] }> {
  return apiRequest<{ tasks: TaskItem[] }>(`/api/fests/${festId}/tasks/${taskId}/toggle`, {
    method: 'PATCH',
  });
}

export function deleteTaskApi(
  festId: string,
  taskId: string
): Promise<{ tasks: TaskItem[] }> {
  return apiRequest<{ tasks: TaskItem[] }>(`/api/fests/${festId}/tasks/${taskId}`, {
    method: 'DELETE',
  });
}

export function approveApprovalApi(
  festId: string,
  approvalId: string
): Promise<{ approvals: ApprovalItem[] }> {
  return apiRequest<{ approvals: ApprovalItem[] }>(
    `/api/fests/${festId}/approvals/${approvalId}/approve`,
    { method: 'POST' }
  );
}

export function updateApprovalStatusApi(
  festId: string,
  approvalId: string,
  status: ApprovalItem['status']
): Promise<{ approvals: ApprovalItem[] }> {
  return apiRequest<{ approvals: ApprovalItem[] }>(
    `/api/fests/${festId}/approvals/${approvalId}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  );
}
