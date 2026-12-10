import { estimateLoan } from './loanService';
import { apiRequest } from './apiClient';

jest.mock('./apiClient');

test('estimateLoan posts the inputs and returns the estimate', async () => {
  apiRequest.mockResolvedValue({ monthlyPayment: '155.54' });

  await expect(estimateLoan({ loanAmount: '5000.00', termMonths: 36, interestRate: '7.5' })).resolves.toEqual({
    monthlyPayment: '155.54',
  });
  expect(apiRequest).toHaveBeenCalledWith('/api/loan-estimate', {
    method: 'POST',
    body: { loanAmount: '5000.00', termMonths: 36, interestRate: '7.5' },
  });
});
