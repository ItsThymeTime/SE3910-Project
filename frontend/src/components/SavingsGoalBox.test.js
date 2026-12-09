import { render, screen, fireEvent } from '@testing-library/react';
import SavingsGoalBox from './SavingsGoalBox';

// Matches a text line by everything it shows, even when part of it sits in a nested element.
const line = (text) => (_, el) => el?.tagName === 'P' && el.textContent === text;

const goal = {
  monthlyAmount: '300.00',
  months: 12,
  startDate: '2026-12-01',
  lastMonth: '2027-11',
  target: '1590.00',
  difference: '73.60',
  status: 'UNDER_BUDGET',
};

function renderBox(props = {}) {
  const callbacks = { onSet: jest.fn(), onRemove: jest.fn() };
  render(<SavingsGoalBox savingsGoal={null} hasAdjustments {...callbacks} {...props} />);
  return callbacks;
}

const startingBalanceMessage = 'Add your starting balance before setting a savings goal';

test('no goal and entries: No savings goal and a Set savings goal button that calls onSet', () => {
  const { onSet } = renderBox();

  expect(screen.getByText('No savings goal')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Set savings goal' }));
  expect(onSet).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(startingBalanceMessage)).not.toBeInTheDocument();
});

test('no goal and no entries: the starting-balance message and no button', () => {
  renderBox({ hasAdjustments: false });

  expect(screen.getByText(startingBalanceMessage)).toBeInTheDocument();
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  expect(screen.queryByText('No savings goal')).not.toBeInTheDocument();
});

test('a goal shows its amount, through month, and target', () => {
  renderBox({ savingsGoal: goal });

  expect(screen.getByText(line('Savings goal: $300.00 a month'))).toBeInTheDocument();
  expect(screen.getByText('through November 2027')).toBeInTheDocument();
  expect(screen.getByText('Target for today')).toBeInTheDocument();
  expect(screen.getByText('$1,590.00')).toBeInTheDocument();
  expect(screen.queryByText('No savings goal')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Set savings goal' })).not.toBeInTheDocument();
});

test.each([
  ['UNDER_BUDGET', '73.60', '$73.60 under budget', 'goal-status--under'],
  ['OVER_BUDGET', '73.60', '$73.60 over budget', 'goal-status--over'],
  ['ON_TARGET', '0.00', 'On target', 'goal-status--on'],
])('%s shows %p as %p', (status, difference, text, className) => {
  renderBox({ savingsGoal: { ...goal, status, difference } });

  expect(screen.getByText(text)).toHaveClass('goal-status', className);
});

test('Change goal calls onSet and Remove goal calls onRemove', () => {
  const { onSet, onRemove } = renderBox({ savingsGoal: goal });

  fireEvent.click(screen.getByRole('button', { name: 'Change goal' }));
  expect(onSet).toHaveBeenCalledTimes(1);
  expect(onRemove).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Remove goal' }));
  expect(onRemove).toHaveBeenCalledTimes(1);
});

test('a running goal still shows when there are no entries', () => {
  renderBox({ savingsGoal: goal, hasAdjustments: false });

  expect(screen.getByText(line('Savings goal: $300.00 a month'))).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Remove goal' })).toBeInTheDocument();
  expect(screen.queryByText(startingBalanceMessage)).not.toBeInTheDocument();
});

test.each([
  { layout: 'a goal', props: { savingsGoal: goal } },
  { layout: 'no goal, with entries', props: { savingsGoal: null, hasAdjustments: true } },
  { layout: 'no goal, no entries', props: { savingsGoal: null, hasAdjustments: false } },
])('the box is focusable by script only, in every layout ($layout)', ({ props }) => {
  renderBox(props);

  expect(screen.getByRole('region', { name: 'Savings goal' })).toHaveAttribute('tabindex', '-1');
});

test.each([
  {
    layout: 'a goal',
    props: { savingsGoal: goal },
    expected: '$300.00 a month through November 2027 Target for today $1,590.00 $73.60 under budget',
  },
  { layout: 'no goal, with entries', props: { savingsGoal: null, hasAdjustments: true }, expected: 'No savings goal' },
  { layout: 'no goal, no entries', props: { savingsGoal: null, hasAdjustments: false }, expected: startingBalanceMessage },
])("screen readers get the box's text as its description ($layout)", ({ props, expected }) => {
  renderBox(props);

  expect(screen.getByRole('region', { name: 'Savings goal' })).toHaveAccessibleDescription(expected);
});
