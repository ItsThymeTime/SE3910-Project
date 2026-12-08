import Modal from './Modal';
import Marker from './Marker';
import { formatLongDate, formatMoney, markerKind } from '../utils/calendarDates';
import './DayDetailsDialog.css';

const MINUS = '−';

/**
 * Read-only list of one day's balance changes: marker, description, "Income · Unplanned",
 * and the amount in green (+) or red (−).
 */
function DayDetailsDialog({ dateKey, adjustments, onClose }) {
  return (
    <Modal title={formatLongDate(dateKey)} onClose={onClose}>
      <ul className="day-details">
        {adjustments.map((adjustment) => {
          const isIncome = adjustment.type === 'INCOME';
          return (
            <li key={adjustment.id} className="day-details-row">
              <Marker kind={markerKind(adjustment)} />
              <div className="day-details-text">
                <span className="day-details-description">{adjustment.description || 'Balance change'}</span>
                <span className="day-details-kind">
                  {isIncome ? 'Income' : 'Expense'} · {adjustment.planned ? 'Planned' : 'Unplanned'}
                </span>
              </div>
              <span className={`day-details-amount ${isIncome ? 'is-income' : 'is-expense'}`}>
                {isIncome ? '+' : MINUS}
                {formatMoney(adjustment.amount)}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="modal-actions">
        <button type="button" className="modal-button" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}

export default DayDetailsDialog;
