// All communication with the backend's login endpoint lives here, so pages never call fetch directly.

const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:8080';

/**
 * Sends the username and password to the backend.
 * Resolves with the username on success; rejects with an Error whose message can be shown to the user.
 */
export async function login(username, password) {
  let response;
  try {
    response = await fetch(`${API_BASE_URL}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
  } catch {
    throw new Error('Could not reach the server. Is the backend running?');
  }

  if (response.status === 401) {
    throw new Error('Invalid username or password');
  }
  if (!response.ok) {
    throw new Error(`Login failed (error ${response.status})`);
  }

  const data = await response.json();
  return data.username;
}
