import Modal from './Modal';
import Marker from './Marker';
import { formatLongDate, formatMoney, markerKind } from '../utils/calendarDates';
import './DayDetailsDialog.css';

const MINUS = '−';

/**
 * One day's balance changes: marker, description, "Income · Unplanned", and the amount in
 * green (+) or red (−). An empty day says so. "Add income/expense" calls onAdd (the page then
 * opens the add pop-up with this day's date).
 */
function DayDetailsDialog({ dateKey, adjustments, onClose, onAdd }) {
  return (
    <Modal title={formatLongDate(dateKey)} onClose={onClose}>
      {adjustments.length === 0 ? (
        <p className="day-details-empty">No income or expenses on this day.</p>
      ) : (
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
      )}
      <div className="modal-actions">
        <button type="button" className="modal-link" onClick={onAdd}>
          Add income/expense
        </button>
        <button type="button" className="modal-button" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}

export default DayDetailsDialog;
