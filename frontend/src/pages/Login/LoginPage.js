import { useState } from 'react';
import { login } from '../../services/authService';
import './LoginPage.css';

/**
 * Username/password form. Calls onLoginSuccess(username) when the backend accepts the credentials.
 */
function LoginPage({ onLoginSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      const loggedInUsername = await login(username, password);
      onLoginSuccess(loggedInUsername);
    } catch (err) {
      setError(err.message);
      setIsSubmitting(false);
    }
  }

  return (
    <main className="login-layout">
      {/* Decorative image panel (left two-thirds); hidden from screen readers */}
      <div className="login-image" aria-hidden="true" />

      <section className="login-panel">
        <form className="card" onSubmit={handleSubmit}>
          <h1>Bank of SE3910</h1>
          <p className="subtitle">Sign in to your account</p>

          <label htmlFor="username">Username</label>
          <input
            id="username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            required
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </section>
    </main>
  );
}

export default LoginPage;
