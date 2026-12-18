// The one place the frontend talks to the API.
// Every request goes through apiRequest(), so the token, errors and expired sessions are
// handled the same way everywhere.

const BASE_URL = import.meta.env.VITE_API_URL ?? '/api';
const TOKEN_KEY = 'incident-tracker.token';

// An error from the API, in the server's standard shape: { error: { code, message, details } }.
export class ApiError extends Error {
  constructor(status, code, message, details = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  // Turns details like [{ path: 'email', message: 'Already exists' }] into { email: 'Already exists' }
  // so a form can show each message under the right field.
  get fieldErrors() {
    const fields = {};
    for (const { path, message } of this.details) {
      if (path && !fields[path]) fields[path] = message;
    }
    return fields;
  }
}

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

// Set by AuthProvider: what to do when a logged-in request comes back 401 (token expired,
// account deleted...). Kept here so this file doesn't need to know about React.
let onUnauthorized = () => {};
export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

export async function apiRequest(path, { method = 'GET', body } = {}) {
  const token = tokenStore.get();
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    // fetch only throws when the server can't be reached at all.
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach the server. Is it running?');
  }

  // 204 No Content (e.g. a delete) has no body to read.
  if (response.status === 204) return null;

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = data?.error;
    const apiError = new ApiError(
      response.status,
      error?.code ?? 'INTERNAL_ERROR',
      error?.message ?? `Request failed (${response.status})`,
      error?.details ?? [],
    );
    // A 401 on a request that carried a token means the session is over.
    // (A 401 from the login form itself just means a wrong password.)
    if (response.status === 401 && token) onUnauthorized(apiError);
    throw apiError;
  }

  return data;
}
