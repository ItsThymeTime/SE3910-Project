import { parseAmountInput } from './calendarDates';

const TERM_MESSAGE = 'Enter a loan term from 1 to 360 months';

/** "$5,000" -> { value: "5000.00" } or { error }. Same limits as the backend: $0.01 to $1,000,000.00. */
export function parseLoanAmount(text) {
  if (text.trim() === '') {
    return { error: 'Enter a loan amount' };
  }
  const parsed = parseAmountInput(text, { zeroMessage: 'Loan amount must be more than $0.00' });
  if (parsed.error) {
    return {
      error:
        parsed.error === 'Enter a number, like 1500 or 1500.00'
          ? 'Enter a number, like 5000 or 5000.00'
          : parsed.error === 'Amount is too large'
            ? 'Loan amount can be at most $1,000,000.00'
            : parsed.error,
    };
  }
  const [whole, fraction] = parsed.value.split('.');
  if (Number(whole) > 1000000 || (whole === '1000000' && fraction !== '00')) {
    return { error: 'Loan amount can be at most $1,000,000.00' };
  }
  return parsed;
}

/** "36" -> { value: 36 }, a whole number of months from 1 to 360. */
export function parseLoanTerm(text) {
  const cleaned = text.trim();
  if (!/^\d+$/.test(cleaned)) {
    return { error: TERM_MESSAGE };
  }
  const value = Number(cleaned);
  if (value < 1 || value > 360) {
    return { error: TERM_MESSAGE };
  }
  return { value };
}

/**
 * "7.125%" -> { value: "7.125" }: a yearly percentage from 0 to 100 with at most 3 decimals.
 * A leading dot means "0." (".5" -> "0.5") and zeros at the end of the decimals are dropped ("7.1250" -> "7.125").
 */
export function parseInterestRate(text) {
  let cleaned = text.trim();
  if (cleaned === '') {
    return { error: 'Enter an interest rate' };
  }
  if (cleaned.endsWith('%')) {
    cleaned = cleaned.slice(0, -1).trim();
  }
  const match = /^(\d*)(?:\.(\d+))?$/.exec(cleaned);
  if (!match || (match[1] === '' && match[2] === undefined)) {
    return { error: 'Enter a number, like 7.5' };
  }
  const whole = match[1] || '0';
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  if (fraction.length > 3) {
    return { error: 'Use at most 3 decimal places' };
  }
  const normalizedWhole = whole.replace(/^0+(?=\d)/, '');
  if (normalizedWhole.length > 3 || Number(normalizedWhole) > 100 || (normalizedWhole === '100' && /[1-9]/.test(fraction))) {
    return { error: 'Interest rate can be at most 100%' };
  }
  return { value: fraction ? `${normalizedWhole}.${fraction}` : normalizedWhole };
}
