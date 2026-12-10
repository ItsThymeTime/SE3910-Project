import Marker from './Marker';
import { formatLongDate, formatMoney, markerKind } from '../utils/calendarDates';
import { describeRepeat } from '../utils/repeats';
import './DayDetailsDialog.css';
import './DeleteAdjustmentDialog.css';

const MINUS = '−';

export const entryName = (adjustment) => adjustment.description || 'Balance change';
export const entryType = (adjustment) => (adjustment.type === 'INCOME' ? 'Income' : 'Expense');
export const signedAmount = (adjustment) =>
  `${adjustment.type === 'INCOME' ? '+' : MINUS}${formatMoney(adjustment.amount)}`;
const lowerFirst = (text) => text.charAt(0).toLowerCase() + text.slice(1);
const entryKind = (adjustment) => `${entryType(adjustment)} · ${adjustment.planned ? 'Planned' : 'Unplanned'}`;

/** One entry as the day pop-up shows it: marker, name, "Expense · Unplanned", the long date, a repeat line if any, signed amount. */
function EntrySummary({ adjustment }) {
  const isIncome = adjustment.type === 'INCOME';
  return (
    <div className="delete-summary day-details-row">
      <Marker kind={markerKind(adjustment)} />
      <div className="day-details-text">
        <span className="day-details-description">{entryName(adjustment)}</span>
        <span className="day-details-kind">{entryKind(adjustment)}</span>
        <span className="day-details-kind">{formatLongDate(adjustment.date)}</span>
        {adjustment.repeat && <span className="day-details-kind">{`Repeats ${lowerFirst(describeRepeat(adjustment.repeat))}`}</span>}
      </div>
      <span className={`day-details-amount ${isIncome ? 'is-income' : 'is-expense'}`}>{signedAmount(adjustment)}</span>
    </div>
  );
}

export default EntrySummary;
