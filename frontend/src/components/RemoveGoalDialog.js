import { useRef, useState } from 'react';
import Modal from './Modal';
import { removeSavingsGoal } from '../services/savingsGoalService';
import { ApiError } from '../services/apiClient';
import './DeleteAdjustmentDialog.css'; // the red "delete-danger" button

/**
 * Asks before stopping today's savings goal. Focus starts on Cancel, so a stray Enter doesn't remove.
 * On success, or a 404 (there was no goal to remove), it calls onRemoved(); the page refreshes
 * /api/me and closes it. Nothing closes it while the request is running.
 */
function RemoveGoalDialog({ onRemoved, onClose, onSessionExpired }) {
  const [isRemoving, setIsRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const removingRef = useRef(false); // blocks a second Remove before React re-renders the disabled button

  function closeUnlessRemoving() {
    if (!removingRef.current) {
      onClose();
    }
  }

  async function handleRemove() {
    if (removingRef.current) {
      return;
    }
    removingRef.current = true;
    setIsRemoving(true);
    setRemoveError('');
    try {
      await removeSavingsGoal();
      onRemoved();
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        onRemoved(); // already gone (e.g. removed in another tab): same result
        return;
      }
      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }
      setRemoveError(err.message);
      removingRef.current = false;
      setIsRemoving(false);
    }
  }

  return (
    <Modal title="Remove savings goal" onClose={closeUnlessRemoving}>
      <p className="delete-intro">Remove your savings goal? Past months keep their goal.</p>

      {removeError && (
        <p className="delete-error" role="alert">
          {removeError}
        </p>
      )}

      <div className="modal-actions">
        <button type="button" className="modal-link" onClick={onClose} disabled={isRemoving} data-autofocus>
          Cancel
        </button>
        <button type="button" className="modal-button delete-danger" onClick={handleRemove} disabled={isRemoving}>
          {isRemoving ? 'Removing…' : 'Remove'}
        </button>
      </div>
    </Modal>
  );
}

export default RemoveGoalDialog;
