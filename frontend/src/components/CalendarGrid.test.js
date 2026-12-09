import { render, screen, fireEvent, within } from '@testing-library/react';
import CalendarGrid from './CalendarGrid';

const adjustmentsByDate = {
  '2026-12-01': [
    { id: 1, date: '2026-12-01', amount: '1500.00', type: 'INCOME', planned: false, description: 'Starting balance' },
    { id: 2, date: '2026-12-01', amount: '950.00', type: 'EXPENSE', planned: true, description: 'Rent' },
  ],
};

function renderGrid(overrides = {}) {
  const props = {
    year: 2026,
    month: 12,
    adjustmentsByDate,
    todayKey: '2026-12-08',
    onPrevMonth: jest.fn(),
    onNextMonth: jest.fn(),
    onSelectDay: jest.fn(),
    ...overrides,
  };
  const view = render(<CalendarGrid {...props} />);
  return { ...view, props };
}

test('shows the month label and Sunday-first weekday headers', () => {
  renderGrid();

  expect(screen.getByRole('heading', { name: 'December 2026' })).toBeInTheDocument();
  const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
  expect(headers).toEqual(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
});

test('highlights today', () => {
  const { container } = renderGrid();

  const today = container.querySelector('[aria-current="date"]');
  expect(today).toHaveTextContent('8');
  expect(today).toHaveClass('calendar-day--today');
  expect(container.querySelectorAll('.calendar-day--today')).toHaveLength(1);
});

test('shows one marker per kind present, in legend order', () => {
  renderGrid();

  const day = screen.getByRole('button', { name: 'December 1, 2 balance changes' });
  const markers = day.querySelectorAll('.marker');
  expect([...markers].map((m) => m.className)).toEqual([
    'marker marker--unplanned-income',
    'marker marker--planned-expense',
  ]);
});

test('marked days are buttons that call onSelectDay', () => {
  const { props } = renderGrid();

  fireEvent.click(screen.getByRole('button', { name: 'December 1, 2 balance changes' }));

  expect(props.onSelectDay).toHaveBeenCalledWith('2026-12-01');
});

test('unmarked days are buttons too, named "no balance changes"', () => {
  const { props } = renderGrid();

  fireEvent.click(screen.getByRole('button', { name: 'December 2, no balance changes' }));

  expect(props.onSelectDay).toHaveBeenCalledWith('2026-12-02');
});

test('only the days of the month are buttons', () => {
  renderGrid();

  expect(screen.getAllByRole('button', { name: /balance change/ })).toHaveLength(31);
});

test('month arrows call onPrevMonth / onNextMonth', () => {
  const { props } = renderGrid();

  fireEvent.click(screen.getByRole('button', { name: 'Previous month' }));
  fireEvent.click(screen.getByRole('button', { name: 'Next month' }));

  expect(props.onPrevMonth).toHaveBeenCalledTimes(1);
  expect(props.onNextMonth).toHaveBeenCalledTimes(1);
});

test('shows the four-item legend', () => {
  renderGrid();

  const legend = screen.getByRole('list', { name: 'Legend' });
  expect(within(legend).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
    'Planned income',
    'Unplanned income',
    'Planned expense',
    'Unplanned expense',
  ]);
});
