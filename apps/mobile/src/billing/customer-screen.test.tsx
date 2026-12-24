import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { CUSTOMER, OWNER } from './billing-test-data';
import { CustomerScreen } from './customer-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const from = supabase.from as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  fakeTables(from, {
    customer_dues: CUSTOMER({ gstin: '27ABCDE1234F1Z5', address: 'Kothrud' }),
    invoices: [
      {
        id: 'inv-2',
        number: 'INV/2026-27/0002',
        invoice_date: '2026-12-20',
        grand_total: 120,
        balance_due: 120,
        status: 'active',
        created_at: '2026-12-20T10:00:00Z',
      },
      {
        id: 'inv-1',
        number: 'INV/2026-27/0001',
        invoice_date: '2026-12-10',
        grand_total: 100,
        balance_due: 50,
        status: 'active',
        created_at: '2026-12-10T10:00:00Z',
      },
    ],
    payments: [
      {
        id: 'p1',
        invoice_id: 'inv-1',
        amount: 50,
        method: 'upi',
        paid_on: '2026-12-12',
        voided_at: null,
        created_at: '2026-12-12T10:00:00Z',
        invoices: { number: 'INV/2026-27/0001' },
      },
    ],
  });
});

describe('CustomerScreen', () => {
  it('shows details, balance due, invoices and payments, and a New invoice button', async () => {
    await renderWithClient(<CustomerScreen customerId="c1" />);
    expect(await screen.findByText('Asha Patil')).toBeTruthy();
    expect(screen.getByTestId('customer-details')).toHaveTextContent(
      /9876543210.*27ABCDE1234F1Z5.*Kothrud/,
    );
    expect(screen.getByTestId('customer-due')).toHaveTextContent('₹170.00');
    expect(await screen.findByTestId('customer-invoice-inv-2')).toHaveTextContent(
      /INV\/2026-27\/0002.*₹120\.00/,
    );
    expect(screen.getByTestId('customer-payment-p1')).toHaveTextContent(
      /₹50\.00.*UPI.*INV\/2026-27\/0001/,
    );
    await fireEvent.press(screen.getByTestId('customer-invoice-inv-1'));
    expect(router.push).toHaveBeenCalledWith('/m/invoices/inv-1');
    await fireEvent.press(screen.getByTestId('customer-new-invoice'));
    expect(router.push).toHaveBeenCalledWith('/m/invoices/new?customer=c1');
    await fireEvent.press(screen.getByTestId('customer-edit'));
    expect(router.push).toHaveBeenCalledWith('/m/customers/c1/edit');
  });
});
