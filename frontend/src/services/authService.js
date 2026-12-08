import { apiRequest, ApiError } from './apiClient';

// "Me" = { username, firstName, lastName, balance: "1663.60", hasAdjustments: true }

/** Logs in; resolves with the user's summary. Rejects with an ApiError whose message can be shown. */
export function login(username, password) {
  return apiRequest('/api/login', { method: 'POST', body: { username, password } });
}

/** Ends the session on the backend. */
export async function logout() {
  await apiRequest('/api/logout', { method: 'POST' });
}

/** The logged-in user's summary, or null when nobody is logged in. */
export async function getMe() {
  try {
    return await apiRequest('/api/me');
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      return null;
    }
    throw err;
  }
}
