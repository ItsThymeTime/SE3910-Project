import { useEffect, useState } from 'react';
import AddAdjustmentDialog from '../../components/AddAdjustmentDialog';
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
 * with the welcome message, the current balance, "Add income/expense" and Log out.
 * Only one pop-up shows at a time: the starting balance, a day's details, or the add pop-up.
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
  const [adding, setAdding] = useState(null); // null, or { date: 'YYYY-MM-DD', returnToDay: 'YYYY-MM-DD' | null }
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

  // The add pop-up: opened from the panel (date = today, back to the calendar afterwards) or from a
  // day's pop-up (date = that day, back to that day's pop-up afterwards).
  function openAddFromPanel() {
    setAdding({ date: todayKey, returnToDay: null });
  }

  function openAddFromDay() {
    setAdding({ date: selectedDay, returnToDay: selectedDay });
    setSelectedDay(null); // one pop-up at a time
  }

  function finishAdding() {
    const returnToDay = adding?.returnToDay ?? null;
    setAdding(null);
    if (returnToDay) {
      setSelectedDay(returnToDay);
    }
  }

  function handleAdjustmentSaved() {
    onMeChanged(); // new balance
    setReloadCount((count) => count + 1); // new markers; the calendar stays on the month being viewed
    finishAdding();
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
        <div className="calendar-add-row">
          <button type="button" className="modal-button calendar-add" onClick={openAddFromPanel}>
            Add income/expense
          </button>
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
          onAdd={openAddFromDay}
        />
      )}
      {adding && (
        <AddAdjustmentDialog
          initialDate={adding.date}
          todayKey={todayKey}
          onSaved={handleAdjustmentSaved}
          onClose={finishAdding}
          onSessionExpired={onSessionExpired}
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
