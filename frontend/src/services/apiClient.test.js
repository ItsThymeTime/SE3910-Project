import { apiRequest, ApiError } from './apiClient';

function jsonResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: () => Promise.resolve(body),
  };
}

function setCookie(value) {
  document.cookie = value;
}

function clearCsrfCookie() {
  document.cookie = 'XSRF-TOKEN=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
}

beforeEach(() => {
  global.fetch = jest.fn();
  clearCsrfCookie();
});

test('sends JSON and returns parsed body', async () => {
  fetch.mockResolvedValue(jsonResponse(200, { username: 'testuser' }));

  const result = await apiRequest('/api/me');

  expect(result).toEqual({ username: 'testuser' });
  expect(fetch).toHaveBeenCalledWith('/api/me', expect.objectContaining({ method: 'GET' }));
});

test('returns null for 204', async () => {
  setCookie('XSRF-TOKEN=abc');
  fetch.mockResolvedValue({ ok: true, status: 204, json: () => Promise.reject(new Error('no body')) });

  await expect(apiRequest('/api/logout', { method: 'POST' })).resolves.toBeNull();
});

test('adds X-XSRF-TOKEN header from the cookie on POST', async () => {
  setCookie('XSRF-TOKEN=abc%3D');
  fetch.mockResolvedValue(jsonResponse(201, { id: 1 }));

  await apiRequest('/api/adjustments/starting-balance', { method: 'POST', body: { amount: '1500.00' } });

  const [, options] = fetch.mock.calls[0];
  expect(options.headers['X-XSRF-TOKEN']).toBe('abc=');
  expect(options.headers['Content-Type']).toBe('application/json');
  expect(options.body).toBe(JSON.stringify({ amount: '1500.00' }));
});

test('fetches a CSRF token first when the cookie is missing', async () => {
  fetch
    .mockImplementationOnce(() => {
      setCookie('XSRF-TOKEN=fresh');   // what the backend's Set-Cookie would do
      return Promise.resolve(jsonResponse(401, { message: 'Not logged in' }));
    })
    .mockResolvedValueOnce(jsonResponse(200, { username: 'testuser' }));

  await apiRequest('/api/login', { method: 'POST', body: { username: 'u', password: 'p' } });

  expect(fetch.mock.calls[0][0]).toBe('/api/me');
  expect(fetch.mock.calls[1][0]).toBe('/api/login');
  expect(fetch.mock.calls[1][1].headers['X-XSRF-TOKEN']).toBe('fresh');
});

test('throws ApiError with the server message and status', async () => {
  setCookie('XSRF-TOKEN=abc');
  fetch.mockResolvedValue(jsonResponse(401, { message: 'Invalid username or password' }));

  const error = await apiRequest('/api/login', { method: 'POST', body: {} }).catch((e) => e);

  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(401);
  expect(error.message).toBe('Invalid username or password');
});

test('uses a generic message when the error has no JSON body', async () => {
  fetch.mockResolvedValue({ ok: false, status: 500, json: () => Promise.reject(new Error('not json')) });

  const error = await apiRequest('/api/me').catch((e) => e);

  expect(error.status).toBe(500);
  expect(error.message).toBe('Request failed (error 500)');
});

test('throws ApiError(0) when the network fails', async () => {
  fetch.mockRejectedValue(new TypeError('Failed to fetch'));

  const error = await apiRequest('/api/me').catch((e) => e);

  expect(error).toBeInstanceOf(ApiError);
  expect(error.status).toBe(0);
  expect(error.message).toBe('Could not reach the server. Is the backend running?');
});
