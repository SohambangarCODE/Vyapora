import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { OWNER } from './inventory-test-data';
import { PurchaseScreen } from './purchase-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const PURCHASE = (over: Record<string, unknown> = {}) => ({
  id: 'p1',
  supplier_id: 's1',
  bill_no: 'B-17',
  bill_date: '2026-12-20',
  note: null,
  total: 655,
  status: 'active',
  cancel_reason: null,
  created_at: '2026-12-20T09:00:00Z',
  suppliers: { name: 'Sharma Traders' },
  purchase_lines: [
    { id: 'l1', item_id: 'i1', qty: 10, unit_cost: 40.5, items: { name: 'Engine oil', unit: 'l' } },
    {
      id: 'l2',
      item_id: 'i2',
      qty: 2.5,
      unit_cost: 100,
      items: { name: 'Brake pad', unit: 'pcs' },
    },
  ],
  ...over,
});

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  rpc.mockResolvedValue({ data: null, error: null });
});

describe('PurchaseScreen', () => {
  it('shows lines, total, supplier and bill number', async () => {
    fakeTables(from, { purchases: PURCHASE() });
    await renderWithClient(<PurchaseScreen purchaseId="p1" />);
    expect(await screen.findByTestId('purchase-total')).toHaveTextContent('₹655.00');
    expect(screen.getByTestId('purchase-header')).toHaveTextContent(/Sharma Traders/);
    expect(screen.getByTestId('purchase-header')).toHaveTextContent(/B-17/);
    expect(screen.getByTestId('purchase-line-l1')).toHaveTextContent(/Engine oil/);
    expect(screen.getByTestId('purchase-line-l1')).toHaveTextContent(/10 litre/);
    expect(screen.getByTestId('purchase-line-l1')).toHaveTextContent(/₹405\.00/);
  });

  it('Cancel asks for a reason and calls cancel_purchase', async () => {
    fakeTables(from, { purchases: PURCHASE() });
    await renderWithClient(<PurchaseScreen purchaseId="p1" />);
    await fireEvent.press(await screen.findByTestId('purchase-cancel'));
    await fireEvent.press(screen.getByTestId('cancel-confirm'));
    expect(rpc).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('cancel-reason'), 'Wrong supplier');
    await fireEvent.press(screen.getByTestId('cancel-confirm'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('cancel_purchase', {
        p_purchase_id: 'p1',
        p_reason: 'Wrong supplier',
      }),
    );
  });

  it('a cancelled purchase shows its reason and no Cancel button', async () => {
    fakeTables(from, {
      purchases: PURCHASE({ status: 'cancelled', cancel_reason: 'Wrong supplier' }),
    });
    await renderWithClient(<PurchaseScreen purchaseId="p1" />);
    expect(await screen.findByTestId('purchase-cancelled')).toHaveTextContent(/Wrong supplier/);
    expect(screen.queryByTestId('purchase-cancel')).toBeNull();
  });
});
