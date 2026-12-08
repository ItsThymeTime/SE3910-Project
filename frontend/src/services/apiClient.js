// The one place the frontend talks to the backend.
// - URLs are relative (/api/...): Create React App's dev proxy forwards them to the backend on port 8080,
//   so the browser treats frontend and backend as the same site and sends the session cookie automatically.
// - Spring Security's CSRF protection: the backend puts a token in the XSRF-TOKEN cookie, and every
//   request that changes something (POST, PUT, DELETE) must send it back in the X-XSRF-TOKEN header.

const CSRF_COOKIE = 'XSRF-TOKEN';
const CSRF_HEADER = 'X-XSRF-TOKEN';

/** An error response from the API, with the HTTP status (0 = the server could not be reached). */
export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

function readCsrfToken() {
  const match = document.cookie.split('; ').find((part) => part.startsWith(`${CSRF_COOKIE}=`));
  return match ? decodeURIComponent(match.slice(CSRF_COOKIE.length + 1)) : null;
}

async function send(path, options) {
  try {
    return await fetch(path, options);
  } catch {
    throw new ApiError(0, 'Could not reach the server. Is the backend running?');
  }
}

/**
 * Sends a request and returns the parsed JSON body (null for "204 No Content").
 * Throws ApiError for any non-2xx response, using the server's {"message": ...} when present.
 */
export async function apiRequest(path, { method = 'GET', body } = {}) {
  const headers = { Accept: 'application/json' };

  if (method !== 'GET') {
    // The token cookie is removed on logout; any GET makes the backend issue a new one.
    if (!readCsrfToken()) {
      await send('/api/me', { method: 'GET', headers: { Accept: 'application/json' } });
    }
    const token = readCsrfToken();
    if (token) {
      headers[CSRF_HEADER] = token;
    }
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const response = await send(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (response.status === 204) {
    return null;
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.message ?? `Request failed (error ${response.status})`);
  }
  return data;
}
