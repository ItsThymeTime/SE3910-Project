import { useState } from 'react';
import './App.css';
import LoginPage from './pages/Login/LoginPage';
import WelcomePage from './pages/Welcome/WelcomePage';

// sessionStorage keeps the user logged in across page refreshes, and clears when the browser tab closes.
const SESSION_KEY = 'budgetUsername';

function App() {
  const [username, setUsername] = useState(() => sessionStorage.getItem(SESSION_KEY));

  function handleLoginSuccess(loggedInUsername) {
    sessionStorage.setItem(SESSION_KEY, loggedInUsername);
    setUsername(loggedInUsername);
  }

  function handleLogout() {
    sessionStorage.removeItem(SESSION_KEY);
    setUsername(null);
  }

  if (!username) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }
  return <WelcomePage username={username} onLogout={handleLogout} />;
}

export default App;
