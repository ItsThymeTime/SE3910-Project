import { useRef } from 'react';
import './CalendarTabs.css';

const TABS = [
  { key: 'calendar', label: 'Calendar' },
  { key: 'estimator', label: 'Estimator' },
];

/**
 * Two folder-style tabs above the main area: "Calendar" and "Estimator".
 * selected = 'calendar' or 'estimator'; onSelect(key) is called when one is chosen (clicked, or reached with
 * the arrow keys / Home / End, which also move focus to it). Only the selected tab is in the Tab order.
 * The tab ids are `${idPrefix}-tab-<key>` and they control `${idPrefix}-panel-<key>`; the caller renders the panels.
 */
function CalendarTabs({ selected, onSelect, idPrefix }) {
  const tabRefs = useRef({});

  function handleKeyDown(event, index) {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return; // e.g. Alt+Left is the browser's Back
    }
    let target;
    if (event.key === 'ArrowRight') {
      target = (index + 1) % TABS.length;
    } else if (event.key === 'ArrowLeft') {
      target = (index - 1 + TABS.length) % TABS.length;
    } else if (event.key === 'Home') {
      target = 0;
    } else if (event.key === 'End') {
      target = TABS.length - 1;
    } else {
      return;
    }
    event.preventDefault();
    onSelect(TABS[target].key);
    tabRefs.current[TABS[target].key]?.focus();
  }

  return (
    <div className="calendar-tabs" role="tablist" aria-label="Main view">
      {TABS.map(({ key, label }, index) => (
        <button
          key={key}
          ref={(node) => {
            tabRefs.current[key] = node;
          }}
          type="button"
          role="tab"
          id={`${idPrefix}-tab-${key}`}
          aria-selected={selected === key}
          aria-controls={`${idPrefix}-panel-${key}`}
          tabIndex={selected === key ? 0 : -1}
          className={selected === key ? 'calendar-tab calendar-tab-selected' : 'calendar-tab'}
          onClick={() => onSelect(key)}
          onKeyDown={(event) => handleKeyDown(event, index)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export default CalendarTabs;
