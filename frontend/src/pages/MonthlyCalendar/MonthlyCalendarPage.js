import { useEffect, useState } from 'react';
import AddAdjustmentDialog from '../../components/AddAdjustmentDialog';
import CalendarGrid from '../../components/CalendarGrid';
import DayDetailsDialog from '../../components/DayDetailsDialog';
import DeleteAdjustmentDialog from '../../components/DeleteAdjustmentDialog';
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
 * Only one pop-up shows at a time: the starting balance, a day's details, the add pop-up, or the
 * delete pop-up (opened from a day with entries).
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
  const [deletingDay, setDeletingDay] = useState(null); // null, or the 'YYYY-MM-DD' whose entry is being deleted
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

  // Hides the starting-balance pop-up until the next login (App clears the flag on login and logout).
  function skipStartingBalance() {
    sessionStorage.setItem(SKIP_KEY, 'true');
    setSkipped(true);
  }

  function handleSkip() {
    skipStartingBalance();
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

  function handleAdjustmentSaved(saved) {
    onMeChanged(); // new balance
    // Show the new entry straight away if it's in the month on screen (so the day pop-up never
    // briefly says the day is empty); the reload below then replaces the list with the server's.
    const shownPrefix = `${shown.year}-${String(shown.month).padStart(2, '0')}-`;
    if (saved?.date?.startsWith(shownPrefix)) {
      setAdjustments((list) => [...list, saved]);
    }
    setReloadCount((count) => count + 1); // new markers; the calendar stays on the month being viewed
    finishAdding();
  }

  // The delete pop-up: opened from a day's pop-up. Cancel on its first step goes back to that day;
  // OK at the end goes back to the calendar.
  function openDeleteFromDay() {
    setDeletingDay(selectedDay);
    setSelectedDay(null); // one pop-up at a time
  }

  function backFromDelete() {
    const day = deletingDay;
    setDeletingDay(null);
    setSelectedDay(day);
  }

  function finishDeleting() {
    setDeletingDay(null);
  }

  function handleAdjustmentDeleted(deleted) {
    // First: a user who deletes entries is tidying up, not starting over, so the starting-balance
    // pop-up must not appear when the refreshed balance reports "no entries" (until the next login).
    skipStartingBalance();
    setAdjustments((list) => list.filter((adjustment) => adjustment.id !== deleted.id)); // marker goes at once
    onMeChanged(); // new balance
    setReloadCount((count) => count + 1); // the server's list; the calendar stays on this month
  }

  // The entry was already gone (e.g. deleted in another tab): refresh what the page shows.
  function handleEntryMissing() {
    skipStartingBalance();
    onMeChanged();
    setReloadCount((count) => count + 1);
  }

  const adjustmentsByDate = groupByDate(adjustments);
  const showStartingBalance = !me.hasAdjustments && !skipped;
  // While any pop-up is open the page behind it is inert: it can't be clicked or reached with Tab,
  // so keyboard users can't open a second pop-up underneath the first.
  const popupOpen = showStartingBalance || selectedDay !== null || adding !== null || deletingDay !== null;

  return (
    <div className="calendar-layout">
      <main className="calendar-main" inert={popupOpen}>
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

      <aside className="calendar-panel" inert={popupOpen}>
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
          onDelete={openDeleteFromDay}
        />
      )}
      {deletingDay && (
        <DeleteAdjustmentDialog
          dateKey={deletingDay}
          adjustments={adjustmentsByDate[deletingDay] ?? []}
          onDeleted={handleAdjustmentDeleted}
          onEntryMissing={handleEntryMissing}
          onBack={backFromDelete}
          onDone={finishDeleting}
          onSessionExpired={onSessionExpired}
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
