import { useEffect, useState } from 'react';
import CalendarGrid from '../../components/CalendarGrid';
import DayDetailsDialog from '../../components/DayDetailsDialog';
import StartingBalanceDialog from '../../components/StartingBalanceDialog';
import { getMonth } from '../../services/adjustmentService';
import { ApiError } from '../../services/apiClient';
import { formatMoney, groupByDate, toDateKey } from '../../utils/calendarDates';
import './MonthlyCalendarPage.css';

// Set when the user skips the starting-balance pop-up; App clears it on login and logout,
// so the pop-up stays hidden until the next login.
export const SKIP_KEY = 'startingBalanceSkipped';

/**
 * The main page after login: the month calendar on the left two-thirds, and a panel on the right
 * with the welcome message, the current balance and Log out.
 * me = { username, firstName, lastName, balance: "1663.60", hasAdjustments }
 */
function MonthlyCalendarPage({ me, onLogout, onMeChanged, onSessionExpired }) {
  const today = new Date();
  const todayKey = toDateKey(today);
  const [shown, setShown] = useState({ year: today.getFullYear(), month: today.getMonth() + 1 });
  const [adjustments, setAdjustments] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [reloadCount, setReloadCount] = useState(0);
  const [selectedDay, setSelectedDay] = useState(null);
  const [skipped, setSkipped] = useState(() => sessionStorage.getItem(SKIP_KEY) === 'true');

  useEffect(() => {
    let current = true; // ignores a slow answer for a month the user has already left
    setLoadError('');
    getMonth(shown.year, shown.month)
      .then((list) => {
        if (current) {
          setAdjustments(list);
        }
      })
      .catch((err) => {
        if (!current) {
          return;
        }
        if (err instanceof ApiError && err.status === 401) {
          onSessionExpired();
          return;
        }
        setAdjustments([]);
        setLoadError(`Could not load this month: ${err.message}`);
      });
    return () => {
      current = false;
    };
  }, [shown, reloadCount, onSessionExpired]);

  function changeMonth(step) {
    setSelectedDay(null);
    setShown(({ year, month }) => {
      const next = new Date(year, month - 1 + step, 1);
      return { year: next.getFullYear(), month: next.getMonth() + 1 };
    });
  }

  function handleSkip() {
    sessionStorage.setItem(SKIP_KEY, 'true');
    setSkipped(true);
  }

  function handleStartingBalanceSaved() {
    onMeChanged();
    setReloadCount((count) => count + 1);
  }

  const adjustmentsByDate = groupByDate(adjustments);
  const showStartingBalance = !me.hasAdjustments && !skipped;

  return (
    <div className="calendar-layout">
      <main className="calendar-main">
        {loadError && (
          <p className="calendar-error" role="alert">
            {loadError}
          </p>
        )}
        <CalendarGrid
          year={shown.year}
          month={shown.month}
          adjustmentsByDate={adjustmentsByDate}
          todayKey={todayKey}
          onPrevMonth={() => changeMonth(-1)}
          onNextMonth={() => changeMonth(1)}
          onSelectDay={setSelectedDay}
        />
      </main>

      <aside className="calendar-panel">
        <h1>
          Welcome, {me.firstName} {me.lastName}
        </h1>
        <div className="calendar-balance">
          <span className="calendar-balance-label">Current balance</span>
          <span className="calendar-balance-amount">{formatMoney(me.balance)}</span>
        </div>
        <button type="button" className="calendar-logout" onClick={onLogout}>
          Log out
        </button>
      </aside>

      {selectedDay && (
        <DayDetailsDialog
          dateKey={selectedDay}
          adjustments={adjustmentsByDate[selectedDay] ?? []}
          onClose={() => setSelectedDay(null)}
        />
      )}
      {showStartingBalance && (
        <StartingBalanceDialog
          onSaved={handleStartingBalanceSaved}
          onSkip={handleSkip}
          onSessionExpired={onSessionExpired}
        />
      )}
    </div>
  );
}

export default MonthlyCalendarPage;
