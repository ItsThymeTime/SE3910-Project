import { useCallback, useEffect, useState } from 'react';
import './App.css';
import LoginPage from './pages/Login/LoginPage';
import MonthlyCalendarPage, { SKIP_KEY } from './pages/MonthlyCalendar/MonthlyCalendarPage';
import { getMe, logout } from './services/authService';

/**
 * The backend session decides who is logged in. On load App asks GET /api/me:
 * me is undefined while waiting (nothing shown), null for the login page, or the user's summary
 * for the calendar page.
 */
function App() {
  const [me, setMe] = useState(undefined);

  useEffect(() => {
    getMe()
      .then(setMe)
      .catch(() => setMe(null)); // backend unreachable: the login page shows the error on sign-in
  }, []);

  function handleLoginSuccess(loggedInMe) {
    sessionStorage.removeItem(SKIP_KEY);
    setMe(loggedInMe);
  }

  async function handleLogout() {
    try {
      await logout();
    } finally {
      sessionStorage.removeItem(SKIP_KEY);
      setMe(null);
    }
  }

  // Resolves to true once the new /api/me is stored, or false if the call failed (never rejects).
  const handleMeChanged = useCallback(
    () =>
      getMe()
        .then((next) => {
          setMe(next);
          return true;
        })
        .catch(() => false), // keep showing the last balance; the next call will report any problem
    []
  );

  const handleSessionExpired = useCallback(() => setMe(null), []);

  if (me === undefined) {
    return null;
  }
  if (me === null) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }
  return (
    <MonthlyCalendarPage
      me={me}
      onLogout={handleLogout}
      onMeChanged={handleMeChanged}
      onSessionExpired={handleSessionExpired}
    />
  );
}

export default App;
