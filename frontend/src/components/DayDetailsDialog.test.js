import { render, screen, fireEvent, within } from '@testing-library/react';
import DayDetailsDialog from './DayDetailsDialog';

const adjustments = [
  { id: 1, date: '2026-12-01', amount: '1500.00', type: 'INCOME', planned: false, description: 'Starting balance' },
  { id: 2, date: '2026-12-01', amount: '950.00', type: 'EXPENSE', planned: true, description: 'Rent' },
];

function renderDialog(overrides = {}) {
  const onClose = jest.fn();
  render(
    <DayDetailsDialog dateKey="2026-12-01" adjustments={adjustments} onClose={onClose} onAdd={jest.fn()} onDelete={jest.fn()} onEdit={jest.fn()} {...overrides} />
  );
  return onClose;
}

test('an empty day says so', () => {
  renderDialog({ adjustments: [] });

  expect(screen.getByText('No income or expenses on this day.')).toBeInTheDocument();
  expect(screen.queryByRole('list')).not.toBeInTheDocument();
});

test('the add button calls onAdd', () => {
  const onAdd = jest.fn();
  renderDialog({ onAdd });

  fireEvent.click(screen.getByRole('button', { name: 'Add income/expense' }));

  expect(onAdd).toHaveBeenCalledTimes(1);
});

test('shows the full date as the title', () => {
  renderDialog();

  expect(screen.getByRole('dialog', { name: 'Tuesday, December 1, 2026' })).toBeInTheDocument();
});

test('lists each adjustment with marker, description, kind text and signed amount', () => {
  renderDialog();

  const rows = screen.getAllByRole('listitem');
  expect(rows).toHaveLength(2);

  expect(within(rows[0]).getByText('Starting balance')).toBeInTheDocument();
  expect(within(rows[0]).getByText('Income · Unplanned')).toBeInTheDocument();
  expect(within(rows[0]).getByText('+$1,500.00')).toBeInTheDocument();
  expect(rows[0].querySelector('.marker--unplanned-income')).not.toBeNull();

  expect(within(rows[1]).getByText('Rent')).toBeInTheDocument();
  expect(within(rows[1]).getByText('Expense · Planned')).toBeInTheDocument();
  expect(within(rows[1]).getByText('−$950.00')).toBeInTheDocument();
  expect(rows[1].querySelector('.marker--planned-expense')).not.toBeNull();
});

test('uses "Balance change" when description is empty', () => {
  renderDialog({ adjustments: [{ ...adjustments[0], description: null }] });

  expect(screen.getByText('Balance change')).toBeInTheDocument();
});

test('closes with the Close button, the × button, Esc, and a backdrop click', () => {
  const onClose = renderDialog();

  fireEvent.click(screen.getByRole('button', { name: 'Close' }));
  fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
  fireEvent.keyDown(document, { key: 'Escape' });
  fireEvent.mouseDown(screen.getByTestId('modal-backdrop'));
  fireEvent.click(screen.getByTestId('modal-backdrop'));

  expect(onClose).toHaveBeenCalledTimes(4);
});

test('does not close when clicking inside the dialog', () => {
  const onClose = renderDialog();

  const dialog = screen.getByRole('dialog');
  fireEvent.mouseDown(dialog);
  fireEvent.click(dialog);
  fireEvent.click(screen.getByText('Rent'));

  expect(onClose).not.toHaveBeenCalled();
});

test('moves focus into the dialog when it opens', () => {
  renderDialog();

  expect(screen.getByRole('dialog')).toContainElement(document.activeElement);
});

test('a day with entries offers Edit entry then Delete entry first in the button row, and it calls onDelete', () => {
  const onDelete = jest.fn();
  renderDialog({ onDelete });

  const names = within(screen.getByRole('dialog')).getAllByRole('button').map((button) => button.textContent === '×' ? button.getAttribute('aria-label') : button.textContent);
  expect(names).toEqual(['Close dialog', 'Edit entry', 'Delete entry', 'Add income/expense', 'Close']);

  fireEvent.click(screen.getByRole('button', { name: 'Delete entry' }));
  expect(onDelete).toHaveBeenCalledTimes(1);
});

test('an empty day has no Delete entry button', () => {
  renderDialog({ adjustments: [] });

  expect(screen.queryByRole('button', { name: 'Delete entry' })).toBeNull();
});

test('Edit entry calls onEdit', () => {
  const onEdit = jest.fn();
  renderDialog({ onEdit });

  fireEvent.click(screen.getByRole('button', { name: 'Edit entry' }));

  expect(onEdit).toHaveBeenCalledTimes(1);
});

test('an empty day has no Edit entry button', () => {
  renderDialog({ adjustments: [] });

  expect(screen.queryByRole('button', { name: 'Edit entry' })).toBeNull();
});

test('a repeating copy shows what it repeats and a single entry does not', () => {
  const repeat = { seriesId: 7, kind: 'EVERY_N_WEEKS', intervalWeeks: 2, monthDays: null, weekday: null, weekOrdinals: null, startDate: '2026-12-01', endDate: null, scheduledDate: '2026-12-01' };
  renderDialog({ adjustments: [{ ...adjustments[1], repeat }, { ...adjustments[0], repeat: null }] });

  const rows = screen.getAllByRole('listitem');
  expect(within(rows[0]).getByText('\u21bb Repeats every 2 weeks')).toBeInTheDocument();
  expect(within(rows[1]).queryByText(/Repeats/)).toBeNull();
});
