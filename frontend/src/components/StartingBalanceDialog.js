import { useRef, useState } from 'react';
import Modal from './Modal';
import { parseAmountInput } from '../utils/calendarDates';
import { saveStartingBalance } from '../services/adjustmentService';
import { ApiError } from '../services/apiClient';
import './StartingBalanceDialog.css';

/**
 * Invites a new user (no balance changes yet) to enter their starting balance.
 * Saving records it as an unplanned income dated today. Skipping (button, ×, Esc, or a click
 * outside) is always allowed: the user is prompted, never forced.
 */
function StartingBalanceDialog({ onSaved, onSkip, onSessionExpired }) {
  const [amountText, setAmountText] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const savingRef = useRef(false); // blocks a second submit before React re-renders the disabled button

  async function handleSubmit(event) {
    event.preventDefault();
    if (savingRef.current) {
      return;
    }
    const parsed = parseAmountInput(amountText, { zeroMessage: 'Starting balance must be more than $0.00' });
    if (parsed.error) {
      setError(parsed.error);
      return;
    }

    savingRef.current = true;
    setIsSaving(true);
    setError('');
    try {
      await saveStartingBalance(parsed.value);
      onSaved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired(); // the session ended while the pop-up was open: back to login
        return;
      }
      setError(err.message);
      savingRef.current = false;
      setIsSaving(false);
    }
  }

  return (
    <Modal title="Set your starting balance" onClose={onSkip}>
      <form className="starting-balance" onSubmit={handleSubmit} noValidate>
        <p className="starting-balance-text">
          Enter how much money you have right now. It is saved as your first balance change, dated today. You
          can skip this and do it later.
        </p>

        <label htmlFor="starting-balance-amount">Starting balance ($)</label>
        <input
          id="starting-balance-amount"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={amountText}
          onChange={(e) => setAmountText(e.target.value)}
          data-autofocus
        />

        {error && (
          <p className="starting-balance-error" role="alert">
            {error}
          </p>
        )}

        <div className="modal-actions">
          <button type="button" className="modal-link" onClick={onSkip}>
            Skip for now
          </button>
          <button type="submit" className="modal-button" disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export default StartingBalanceDialog;
