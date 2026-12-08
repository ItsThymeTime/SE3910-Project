import Marker from './Marker';
import { buildMonthWeeks, markerKinds, monthLabel, parseDateKey, MARKER_KINDS } from '../utils/calendarDates';
import './CalendarGrid.css';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const LEGEND_TEXT = {
  'planned-income': 'Planned income',
  'unplanned-income': 'Unplanned income',
  'planned-expense': 'Planned expense',
  'unplanned-expense': 'Unplanned expense',
};

function dayLabel(key, count) {
  const date = parseDateKey(key).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
  return `${date}, ${count} balance ${count === 1 ? 'change' : 'changes'}`;
}

/**
 * The month grid (Sunday first). Days with balance changes show one marker per kind and are
 * clickable (onSelectDay(key)); other days are plain. Today is outlined in green.
 * month is 1-12; adjustmentsByDate is { 'YYYY-MM-DD': [adjustment, ...] }.
 */
function CalendarGrid({ year, month, adjustmentsByDate, todayKey, onPrevMonth, onNextMonth, onSelectDay }) {
  const weeks = buildMonthWeeks(year, month);

  function renderDay(cell) {
    const adjustments = adjustmentsByDate[cell.key] ?? [];
    const isToday = cell.key === todayKey;
    const className = `calendar-day${isToday ? ' calendar-day--today' : ''}`;
    const todayProps = isToday ? { 'aria-current': 'date' } : {};

    if (adjustments.length === 0) {
      return (
        <div className={className} {...todayProps}>
          <span className="calendar-day-number">{cell.day}</span>
        </div>
      );
    }
    return (
      <button
        type="button"
        className={`${className} calendar-day--marked`}
        aria-label={dayLabel(cell.key, adjustments.length)}
        onClick={() => onSelectDay(cell.key)}
        {...todayProps}
      >
        <span className="calendar-day-number">{cell.day}</span>
        <span className="calendar-day-markers">
          {markerKinds(adjustments).map((kind) => (
            <Marker key={kind} kind={kind} />
          ))}
        </span>
      </button>
    );
  }

  return (
    <section className="calendar">
      <div className="calendar-header">
        <button type="button" className="calendar-nav" aria-label="Previous month" onClick={onPrevMonth}>
          &lsaquo;
        </button>
        <h2>{monthLabel(year, month)}</h2>
        <button type="button" className="calendar-nav" aria-label="Next month" onClick={onNextMonth}>
          &rsaquo;
        </button>
      </div>

      <table className="calendar-grid">
        <thead>
          <tr>
            {WEEKDAYS.map((weekday) => (
              <th key={weekday} scope="col">
                {weekday}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, weekIndex) => (
            <tr key={weekIndex}>
              {week.map((cell, dayIndex) => (
                <td key={cell ? cell.key : `blank-${weekIndex}-${dayIndex}`}>{cell && renderDay(cell)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="calendar-legend" aria-label="Legend">
        {MARKER_KINDS.map((kind) => (
          <li key={kind}>
            <Marker kind={kind} />
            {LEGEND_TEXT[kind]}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default CalendarGrid;
