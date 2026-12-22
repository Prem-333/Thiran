export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

export async function apiRequest<T>(url: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (init.body !== undefined && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      headers,
      credentials: init.credentials ?? 'include',
    });
  } catch {
    throw new ApiError(0, 'Unable to reach the FestPilot server.', 'NETWORK_ERROR');
  }

  const contentType = response.headers.get('content-type') || '';
  let payload: unknown = null;
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const errObj =
      payload && typeof payload === 'object'
        ? (payload as { error?: unknown; code?: unknown })
        : {};
    const message =
      typeof errObj.error === 'string' && errObj.error.trim()
        ? errObj.error
        : response.statusText || `Request failed (${response.status})`;
    const code = typeof errObj.code === 'string' ? errObj.code : undefined;
    throw new ApiError(response.status, message, code);
  }

  return payload as T;
}
