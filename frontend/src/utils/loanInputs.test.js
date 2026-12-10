import { parseInterestRate, parseLoanAmount, parseLoanTerm } from './loanInputs';

describe('parseLoanAmount', () => {
  test.each([
    ['5000', '5000.00'],
    ['$5,000.00', '5000.00'],
    ['  250.5 ', '250.50'],
    ['1000000', '1000000.00'],
    ['0.01', '0.01'],
  ])('accepts %s', (text, value) => {
    expect(parseLoanAmount(text)).toEqual({ value });
  });

  test.each([
    ['', 'Enter a loan amount'],
    ['   ', 'Enter a loan amount'],
    ['abc', 'Enter a number, like 5000 or 5000.00'],
    ['-5', 'Enter a number, like 5000 or 5000.00'],
    ['5.123', 'Use at most 2 decimal places'],
    ['0', 'Loan amount must be more than $0.00'],
    ['0.00', 'Loan amount must be more than $0.00'],
    ['1000000.01', 'Loan amount can be at most $1,000,000.00'],
    ['99999999999999', 'Loan amount can be at most $1,000,000.00'],
  ])('rejects %p', (text, error) => {
    expect(parseLoanAmount(text)).toEqual({ error });
  });
});

describe('parseLoanTerm', () => {
  test.each([
    ['36', 36],
    [' 1 ', 1],
    ['360', 360],
  ])('accepts %s', (text, value) => {
    expect(parseLoanTerm(text)).toEqual({ value });
  });

  test.each(['', '0', '361', '1.5', 'abc', '-3'])('rejects %p', (text) => {
    expect(parseLoanTerm(text)).toEqual({ error: 'Enter a loan term from 1 to 360 months' });
  });
});

describe('parseInterestRate', () => {
  test.each([
    ['7.5', '7.5'],
    ['7.125%', '7.125'],
    ['0', '0'],
    [' 100 ', '100'],
    ['100.000', '100'],
    ['.5', '0.5'],
    ['.5%', '0.5'],
    ['7.1250', '7.125'],
    ['7.1200', '7.12'],
    ['0.0', '0'],
  ])('accepts %s', (text, value) => {
    expect(parseInterestRate(text)).toEqual({ value });
  });

  test.each([
    ['', 'Enter an interest rate'],
    ['abc', 'Enter a number, like 7.5'],
    ['-1', 'Enter a number, like 7.5'],
    ['7.5.1', 'Enter a number, like 7.5'],
    ['7.1234', 'Use at most 3 decimal places'],
    ['7.1255', 'Use at most 3 decimal places'],
    ['.', 'Enter a number, like 7.5'],
    ['%', 'Enter a number, like 7.5'],
    ['.%', 'Enter a number, like 7.5'],
    ['100.1', 'Interest rate can be at most 100%'],
  ])('rejects %p', (text, error) => {
    expect(parseInterestRate(text)).toEqual({ error });
  });
});
