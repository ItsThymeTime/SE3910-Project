import './Marker.css';

/**
 * One calendar marker. kind is one of MARKER_KINDS (utils/calendarDates):
 * filled dot = planned, ring = unplanned; green = income, red = expense.
 * Decorative only: the meaning is always given in text next to it or in the day's label.
 */
function Marker({ kind }) {
  return <span className={`marker marker--${kind}`} aria-hidden="true" />;
}

export default Marker;
