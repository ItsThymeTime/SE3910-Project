/**
 * Temporary page shown after login, until the Balance Adjustment, Monthly Calendar
 * and Loan Estimator views are built.
 */
function WelcomePage({ username, onLogout }) {
  return (
    <main className="page">
      <section className="card">
        <h1>Welcome, {username}</h1>
        <p className="subtitle">You are signed in.</p>
        <button type="button" onClick={onLogout}>
          Log out
        </button>
      </section>
    </main>
  );
}

export default WelcomePage;
