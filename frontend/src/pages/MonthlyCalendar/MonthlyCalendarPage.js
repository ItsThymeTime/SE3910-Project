import { useEffect, useId, useRef, useState } from 'react';
import AddAdjustmentDialog from '../../components/AddAdjustmentDialog';
import CalendarGrid from '../../components/CalendarGrid';
import CalendarTabs from '../../components/CalendarTabs';
import DayDetailsDialog from '../../components/DayDetailsDialog';
import DeleteAdjustmentDialog from '../../components/DeleteAdjustmentDialog';
import EditAdjustmentDialog from '../../components/EditAdjustmentDialog';
import RemoveGoalDialog from '../../components/RemoveGoalDialog';
import SavingsGoalBox from '../../components/SavingsGoalBox';
import SavingsGoalDialog from '../../components/SavingsGoalDialog';
import StartingBalanceDialog from '../../components/StartingBalanceDialog';
import { getMonth } from '../../services/adjustmentService';
import { ApiError } from '../../services/apiClient';
import LoanEstimatorPage from '../LoanEstimator/LoanEstimatorPage';
import { formatMoney, groupByDate, toDateKey } from '../../utils/calendarDates';
import './MonthlyCalendarPage.css';

// Set when the user skips the starting-balance pop-up; App clears it on login and logout,
// so the pop-up stays hidden until the next login.
export const SKIP_KEY = 'startingBalanceSkipped';

/**
 * The main page after login: the month calendar on the left two-thirds, and a panel on the right
 * with the welcome message, the current balance, "Add income/expense", the savings goal box and Log out.
 * Only one pop-up shows at a time: the starting balance, a day's details, the add pop-up, the
 * edit or delete pop-up (opened from a day with entries), the set/change savings goal pop-up, or the
 * remove savings goal pop-up.
 * me = { username, firstName, lastName, balance: "1663.60", hasAdjustments,
 *        savingsGoal: today's goal summary (see savingsGoalService) or null }
 */
function MonthlyCalendarPage({ me, onLogout, onMeChanged, onSessionExpired }) {
  const tabIds = useId();
  const [tab, setTab] = useState('calendar'); // 'calendar' or 'estimator'
  const today = new Date();
  const todayKey = toDateKey(today);
  const [shown, setShown] = useState({ year: today.getFullYear(), month: today.getMonth() + 1 });
  const [adjustments, setAdjustments] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [reloadCount, setReloadCount] = useState(0);
  const [selectedDay, setSelectedDay] = useState(null);
  const [adding, setAdding] = useState(null); // null, or { date: 'YYYY-MM-DD', returnToDay: 'YYYY-MM-DD' | null }
  const [deletingDay, setDeletingDay] = useState(null); // null, or the 'YYYY-MM-DD' whose entry is being deleted
  const [editingDay, setEditingDay] = useState(null); // null, or the 'YYYY-MM-DD' whose entry is being edited
  const [loanPopupOpen, setLoanPopupOpen] = useState(false); // the Estimator's loan pop-up, which it draws outside <main>
  const [goalPopup, setGoalPopup] = useState(null); // null, 'set' (set or change) or 'remove'
  const [skipped, setSkipped] = useState(() => sessionStorage.getItem(SKIP_KEY) === 'true');
  const savingsGoal = me.savingsGoal ?? null; // older answers have no savingsGoal field
  const goalBoxRef = useRef(null);
  // Set when a goal pop-up saves or removes: once the refreshed /api/me has redrawn the goal box,
  // focus moves there (the button that opened the pop-up may be gone). Cleared if the refresh fails.
  const focusGoalBoxAfterRefresh = useRef(false);

  useEffect(() => {
    if (focusGoalBoxAfterRefresh.current) {
      focusGoalBoxAfterRefresh.current = false;
      goalBoxRef.current?.focus();
    }
  }, [me]);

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
    // A saved repeat (repeatCount is set) is only its first copy, so it waits for the reload instead.
    const shownPrefix = `${shown.year}-${String(shown.month).padStart(2, '0')}-`;
    if (saved?.repeatCount == null && saved?.date?.startsWith(shownPrefix)) {
      setAdjustments((list) => [...list, saved]);
    }
    setReloadCount((count) => count + 1); // new markers; the calendar stays on the month being viewed
    finishAdding();
  }

  function handleLoanPaymentsAdded() {
    onMeChanged(); // new balance
    setReloadCount((count) => count + 1); // the new payments' markers; the calendar stays on the month being viewed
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

  // The edit pop-up: opened from a day's pop-up, like the delete pop-up. Cancel on its first step goes
  // back to that day; OK at the end goes back to the calendar.
  function openEditFromDay() {
    setEditingDay(selectedDay);
    setSelectedDay(null); // one pop-up at a time
  }

  function backFromEdit() {
    const day = editingDay;
    setEditingDay(null);
    setSelectedDay(day);
  }

  function finishEditing() {
    setEditingDay(null);
  }

  function handleAdjustmentEdited() {
    onMeChanged(); // new balance
    setReloadCount((count) => count + 1); // the edit may move or replace entries: the server's list
  }

  // The entry was already gone (e.g. deleted in another tab): refresh what the page shows.
  function handleEntryMissing() {
    skipStartingBalance();
    onMeChanged();
    setReloadCount((count) => count + 1);
  }

  // The savings goal pop-ups: the new goal, target and over/under come back with /api/me,
  // and focus moves to the goal box once it shows them.
  function handleGoalChanged() {
    focusGoalBoxAfterRefresh.current = true;
    Promise.resolve(onMeChanged()).then((refreshed) => {
      if (refreshed === false) {
        focusGoalBoxAfterRefresh.current = false; // the box didn't change: focus stays on its button
      }
    });
    setGoalPopup(null);
  }

  const adjustmentsByDate = groupByDate(adjustments);
  const showStartingBalance = !me.hasAdjustments && !skipped;
  // While any pop-up is open the page behind it is inert: it can't be clicked or reached with Tab,
  // so keyboard users can't open a second pop-up underneath the first.
  const popupOpen =
    showStartingBalance ||
    selectedDay !== null ||
    adding !== null ||
    deletingDay !== null ||
    editingDay !== null ||
    goalPopup !== null ||
    loanPopupOpen;

  return (
    <div className="calendar-layout">
      <main className="calendar-main" inert={popupOpen}>
        <CalendarTabs selected={tab} onSelect={setTab} idPrefix={tabIds} />
        {/* Both panels stay mounted so the month on screen and what was typed survive switching tabs. */}
        <div
          role="tabpanel"
          id={`${tabIds}-panel-calendar`}
          aria-labelledby={`${tabIds}-tab-calendar`}
          hidden={tab !== 'calendar'}
        >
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
        </div>
        <div
          role="tabpanel"
          id={`${tabIds}-panel-estimator`}
          aria-labelledby={`${tabIds}-tab-estimator`}
          hidden={tab !== 'estimator'}
        >
          <LoanEstimatorPage
            me={me}
            onSessionExpired={onSessionExpired}
            onPaymentsAdded={handleLoanPaymentsAdded}
            onPopupChange={setLoanPopupOpen}
          />
        </div>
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
        <SavingsGoalBox
          ref={goalBoxRef}
          savingsGoal={savingsGoal}
          hasAdjustments={me.hasAdjustments}
          onSet={() => setGoalPopup('set')}
          onRemove={() => setGoalPopup('remove')}
        />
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
          onEdit={openEditFromDay}
        />
      )}
      {editingDay && (
        <EditAdjustmentDialog
          dateKey={editingDay}
          adjustments={adjustmentsByDate[editingDay] ?? []}
          onEdited={handleAdjustmentEdited}
          onEntryMissing={handleEntryMissing}
          onBack={backFromEdit}
          onDone={finishEditing}
          onSessionExpired={onSessionExpired}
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
      {goalPopup === 'set' && (
        <SavingsGoalDialog
          currentGoal={savingsGoal}
          onSaved={handleGoalChanged}
          onClose={() => setGoalPopup(null)}
          onSessionExpired={onSessionExpired}
        />
      )}
      {goalPopup === 'remove' && (
        <RemoveGoalDialog
          onRemoved={handleGoalChanged}
          onClose={() => setGoalPopup(null)}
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
