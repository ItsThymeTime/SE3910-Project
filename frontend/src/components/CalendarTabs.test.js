import { render, screen, fireEvent } from '@testing-library/react';
import CalendarTabs from './CalendarTabs';

function renderTabs(selected = 'calendar') {
  const onSelect = jest.fn();
  render(<CalendarTabs selected={selected} onSelect={onSelect} idPrefix="x" />);
  return onSelect;
}

const calendarTab = () => screen.getByRole('tab', { name: 'Calendar' });
const estimatorTab = () => screen.getByRole('tab', { name: 'Estimator' });

test('shows a tablist with Calendar and Estimator tabs', () => {
  renderTabs();

  const list = screen.getByRole('tablist');
  expect(list).toContainElement(calendarTab());
  expect(list).toContainElement(estimatorTab());
});

test('the selected tab is marked and is the only one in the Tab order', () => {
  renderTabs('estimator');

  expect(estimatorTab()).toHaveAttribute('aria-selected', 'true');
  expect(estimatorTab()).toHaveAttribute('tabindex', '0');
  expect(calendarTab()).toHaveAttribute('aria-selected', 'false');
  expect(calendarTab()).toHaveAttribute('tabindex', '-1');
});

test('each tab has an id and controls its panel', () => {
  renderTabs();

  expect(calendarTab()).toHaveAttribute('id', 'x-tab-calendar');
  expect(calendarTab()).toHaveAttribute('aria-controls', 'x-panel-calendar');
  expect(estimatorTab()).toHaveAttribute('id', 'x-tab-estimator');
  expect(estimatorTab()).toHaveAttribute('aria-controls', 'x-panel-estimator');
});

test('clicking a tab selects it', () => {
  const onSelect = renderTabs();

  fireEvent.click(estimatorTab());

  expect(onSelect).toHaveBeenCalledWith('estimator');
});

test('ArrowRight moves to the next tab and wraps round, moving focus', () => {
  const onSelect = renderTabs('calendar');
  calendarTab().focus();

  fireEvent.keyDown(calendarTab(), { key: 'ArrowRight' });
  expect(onSelect).toHaveBeenLastCalledWith('estimator');
  expect(estimatorTab()).toHaveFocus();

  fireEvent.keyDown(estimatorTab(), { key: 'ArrowRight' });
  expect(onSelect).toHaveBeenLastCalledWith('calendar');
  expect(calendarTab()).toHaveFocus();
});

test('ArrowLeft moves to the previous tab and wraps round, moving focus', () => {
  const onSelect = renderTabs('calendar');
  calendarTab().focus();

  fireEvent.keyDown(calendarTab(), { key: 'ArrowLeft' });
  expect(onSelect).toHaveBeenLastCalledWith('estimator');
  expect(estimatorTab()).toHaveFocus();

  fireEvent.keyDown(estimatorTab(), { key: 'ArrowLeft' });
  expect(onSelect).toHaveBeenLastCalledWith('calendar');
});

test('Home goes to the first tab and End to the last, moving focus', () => {
  const onSelect = renderTabs('calendar');
  calendarTab().focus();

  fireEvent.keyDown(calendarTab(), { key: 'End' });
  expect(onSelect).toHaveBeenLastCalledWith('estimator');
  expect(estimatorTab()).toHaveFocus();

  fireEvent.keyDown(estimatorTab(), { key: 'Home' });
  expect(onSelect).toHaveBeenLastCalledWith('calendar');
  expect(calendarTab()).toHaveFocus();
});

test('other keys do nothing', () => {
  const onSelect = renderTabs();

  fireEvent.keyDown(calendarTab(), { key: 'a' });

  expect(onSelect).not.toHaveBeenCalled();
});

test.each([
  ['Alt+ArrowRight', { key: 'ArrowRight', altKey: true }],
  ['Ctrl+ArrowLeft', { key: 'ArrowLeft', ctrlKey: true }],
  ['Meta+Home', { key: 'Home', metaKey: true }],
  ['Alt+End', { key: 'End', altKey: true }],
])('%s is left to the browser', (_, keys) => {
  const onSelect = renderTabs();

  const notPrevented = fireEvent.keyDown(calendarTab(), keys);

  expect(onSelect).not.toHaveBeenCalled();
  expect(notPrevented).toBe(true);
});
