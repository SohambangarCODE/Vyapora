import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { OWNER } from './billing-test-data';
import { InvoicesScreen } from './invoices-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const from = supabase.from as jest.Mock;
const INVOICE = (over: Record<string, unknown> = {}) => ({
  id: 'inv-1',
  number: 'INV/2026-27/0001',
  invoice_date: '2026-12-20',
  customer_name: 'Asha Patil',
  grand_total: 500,
  paid_amount: 500,
  balance_due: 0,
  status: 'active',
  created_at: '2026-12-20T10:00:00Z',
  ...over,
});

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  from.mockReset();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
});

describe('InvoicesScreen', () => {
  it('lists number, customer or "Walk-in", date, total and a Paid / Part paid / Unpaid / Cancelled badge', async () => {
    from.mockReturnValue(
      fakeQuery([
        INVOICE(),
        INVOICE({
          id: 'inv-2',
          number: 'INV/2026-27/0002',
          customer_name: null,
          paid_amount: 100,
          balance_due: 400,
        }),
        INVOICE({ id: 'inv-3', number: 'INV/2026-27/0003', paid_amount: 0, balance_due: 500 }),
        INVOICE({
          id: 'inv-4',
          number: 'INV/2026-27/0004',
          status: 'cancelled',
          paid_amount: 0,
          balance_due: 0,
        }),
      ]),
    );
    await renderWithClient(<InvoicesScreen />);
    expect(await screen.findByTestId('invoice-row-inv-1')).toHaveTextContent(
      /INV\/2026-27\/0001.*₹500\.00.*Asha Patil.*Paid/,
    );
    expect(screen.getByTestId('invoice-row-inv-2')).toHaveTextContent(/Walk-in.*Part paid/);
    expect(screen.getByTestId('invoice-row-inv-3')).toHaveTextContent(/Unpaid/);
    expect(screen.getByTestId('invoice-row-inv-4')).toHaveTextContent(/Cancelled/);
    expect(from).toHaveBeenCalledWith('invoices');
    await fireEvent.press(screen.getByTestId('invoice-row-inv-3'));
    expect(router.push).toHaveBeenCalledWith('/m/invoices/inv-3');
  });

  it('search and chips All / Unpaid / Cancelled change the query', async () => {
    const q = fakeQuery([]);
    from.mockReturnValue(q);
    await renderWithClient(<InvoicesScreen />);
    await fireEvent.changeText(
      await screen.findByTestId('invoices-search'),
      'INV/2026-27/00, asha',
    );
    await waitFor(() =>
      expect(q.or).toHaveBeenCalledWith(
        'number.ilike.%INV/2026-27/00 asha%,customer_name.ilike.%INV/2026-27/00 asha%',
      ),
    );
    await fireEvent.press(screen.getByTestId('invoices-filter-unpaid'));
    await waitFor(() => expect(q.gt).toHaveBeenCalledWith('balance_due', 0));
    expect(q.eq).toHaveBeenCalledWith('status', 'active');
    await fireEvent.press(screen.getByTestId('invoices-filter-cancelled'));
    await waitFor(() => expect(q.eq).toHaveBeenCalledWith('status', 'cancelled'));
  });

  it('empty state has a New invoice button', async () => {
    from.mockReturnValue(fakeQuery([]));
    await renderWithClient(<InvoicesScreen />);
    expect(await screen.findByText('No invoices yet.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('invoices-new'));
    expect(router.push).toHaveBeenCalledWith('/m/invoices/new');
  });
  it('loads 50 invoices at a time and Load more fetches the next 50', async () => {
    const page = (n: number, offset: number) =>
      Array.from({ length: n }, (_, i) =>
        INVOICE({
          id: `inv-${offset + i}`,
          number: `INV/2026-27/${String(offset + i).padStart(4, '0')}`,
        }),
      );
    const q1 = fakeQuery(page(50, 0));
    const q2 = fakeQuery(page(3, 50));
    from.mockReturnValueOnce(q1).mockReturnValueOnce(q2);
    await renderWithClient(<InvoicesScreen />);
    expect(await screen.findByTestId('invoice-row-inv-49')).toBeTruthy();
    expect(q1.range).toHaveBeenCalledWith(0, 49);
    await fireEvent.press(screen.getByTestId('invoices-more'));
    expect(await screen.findByTestId('invoice-row-inv-52')).toBeTruthy();
    expect(q2.range).toHaveBeenCalledWith(50, 99);
    expect(screen.queryByTestId('invoices-more')).toBeNull();
  });

  it('shows no Load more when the first page is short', async () => {
    from.mockReturnValue(fakeQuery([INVOICE()]));
    await renderWithClient(<InvoicesScreen />);
    expect(await screen.findByTestId('invoice-row-inv-1')).toBeTruthy();
    expect(screen.queryByTestId('invoices-more')).toBeNull();
  });
});
