import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery, fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { OWNER } from './inventory-test-data';
import { SupplierFormScreen } from './supplier-form-screen';
import { SupplierScreen } from './supplier-screen';
import { SuppliersScreen } from './suppliers-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const SUPPLIER = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  name: 'Sharma Traders',
  phone: '9876543210',
  gstin: '27ABCDE1234F1Z5',
  note: null,
  active: true,
  ...over,
});

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  rpc.mockResolvedValue({ data: 's-new', error: null });
});

describe('SuppliersScreen', () => {
  it('lists active suppliers and opens one; Add opens the form', async () => {
    const q = fakeQuery([SUPPLIER(), SUPPLIER({ id: 's2', name: 'Auto Parts Co', gstin: null })]);
    from.mockReturnValue(q);
    await renderWithClient(<SuppliersScreen />);
    expect(await screen.findByTestId('supplier-row-s2')).toHaveTextContent(/Auto Parts Co/);
    expect(q.eq).toHaveBeenCalledWith('active', true);
    await fireEvent.press(screen.getByTestId('supplier-row-s1'));
    expect(router.push).toHaveBeenCalledWith('/m/inventory/suppliers/s1');
    await fireEvent.press(screen.getByTestId('suppliers-add'));
    expect(router.push).toHaveBeenCalledWith('/m/inventory/suppliers/new');
  });

  it('archived filter asks for archived suppliers', async () => {
    const q = fakeQuery([]);
    from.mockReturnValue(q);
    await renderWithClient(<SuppliersScreen />);
    await fireEvent.press(await screen.findByTestId('suppliers-filter-archived'));
    await waitFor(() => expect(q.eq).toHaveBeenCalledWith('active', false));
  });
});

describe('SupplierFormScreen', () => {
  it('adds a supplier with an upper-cased GSTIN', async () => {
    fakeTables(from, {});
    await renderWithClient(<SupplierFormScreen />);
    await fireEvent.changeText(screen.getByTestId('supplier-name'), 'Sharma Traders');
    await fireEvent.changeText(screen.getByTestId('supplier-phone'), '9876543210');
    await fireEvent.changeText(screen.getByTestId('supplier-gstin'), ' 27abcde1234f1z5 ');
    await fireEvent.press(screen.getByTestId('supplier-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_supplier', {
        p_business_id: 'biz-1',
        p_supplier_id: null,
        p_name: 'Sharma Traders',
        p_phone: '9876543210',
        p_gstin: '27ABCDE1234F1Z5',
        p_note: null,
      }),
    );
    expect(router.replace).toHaveBeenCalledWith('/m/inventory/suppliers/s-new');
  });

  it('a wrong GSTIN is caught before saving', async () => {
    fakeTables(from, {});
    await renderWithClient(<SupplierFormScreen />);
    await fireEvent.changeText(screen.getByTestId('supplier-name'), 'Sharma Traders');
    await fireEvent.changeText(screen.getByTestId('supplier-gstin'), '27ABC');
    await fireEvent.press(screen.getByTestId('supplier-save'));
    expect(await screen.findByText(/This GSTIN does not look right/)).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('shows SUPPLIER_NAME_TAKEN and GSTIN_INVALID on the fields', async () => {
    fakeTables(from, {});
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'SUPPLIER_NAME_TAKEN' } });
    await renderWithClient(<SupplierFormScreen />);
    await fireEvent.changeText(screen.getByTestId('supplier-name'), 'Sharma Traders');
    await fireEvent.press(screen.getByTestId('supplier-save'));
    expect(await screen.findByText('You already have a supplier with this name.')).toBeTruthy();
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'GSTIN_INVALID' } });
    await fireEvent.changeText(screen.getByTestId('supplier-gstin'), '27ABCDE1234F1Z5');
    await fireEvent.press(screen.getByTestId('supplier-save'));
    expect(await screen.findByText(/This GSTIN does not look right/)).toBeTruthy();
  });

  it('edits an existing supplier and goes back', async () => {
    fakeTables(from, { suppliers: SUPPLIER() });
    await renderWithClient(<SupplierFormScreen supplierId="s1" />);
    await waitFor(() =>
      expect(screen.getByTestId('supplier-name').props.value).toBe('Sharma Traders'),
    );
    await fireEvent.changeText(screen.getByTestId('supplier-phone'), '');
    await fireEvent.press(screen.getByTestId('supplier-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_supplier', {
        p_business_id: 'biz-1',
        p_supplier_id: 's1',
        p_name: 'Sharma Traders',
        p_phone: null,
        p_gstin: '27ABCDE1234F1Z5',
        p_note: null,
      }),
    );
    expect(router.back).toHaveBeenCalled();
  });
});

describe('SupplierScreen', () => {
  const PURCHASES = [
    {
      id: 'p1',
      bill_no: 'B-17',
      bill_date: '2026-12-20',
      total: 655,
      status: 'active',
      created_at: '2026-12-20T09:00:00Z',
    },
    {
      id: 'p2',
      bill_no: null,
      bill_date: '2026-12-10',
      total: 100,
      status: 'cancelled',
      created_at: '2026-12-10T09:00:00Z',
    },
  ];
  const STOCK_INS = [
    {
      id: 'm1',
      qty: 4,
      unit_cost: 400,
      created_at: '2026-12-22T09:00:00Z',
      items: { name: 'Engine oil', unit: 'l' },
    },
    {
      id: 'm2',
      qty: 2,
      unit_cost: null,
      created_at: '2026-12-15T09:00:00Z',
      items: { name: 'Brake pad', unit: 'pcs' },
    },
  ];

  it('lists its purchases and stock-ins, newest first', async () => {
    fakeTables(from, { suppliers: SUPPLIER(), purchases: PURCHASES, stock_movements: STOCK_INS });
    await renderWithClient(<SupplierScreen supplierId="s1" />);
    expect(await screen.findByTestId('supplier-details')).toHaveTextContent(/27ABCDE1234F1Z5/);
    await screen.findByTestId('history-purchase-p1');
    const order = screen.getAllByTestId(/^history-/).map((n) => n.props.testID);
    expect(order).toEqual([
      'history-stockin-m1',
      'history-purchase-p1',
      'history-stockin-m2',
      'history-purchase-p2',
    ]);
    expect(screen.getByTestId('history-purchase-p1')).toHaveTextContent(/₹655\.00/);
    expect(screen.getByTestId('history-purchase-p2')).toHaveTextContent(/Cancelled/);
    expect(screen.getByTestId('history-stockin-m1')).toHaveTextContent(/Engine oil/);
    expect(screen.getByTestId('history-stockin-m1')).toHaveTextContent(/4 litre/);
    await fireEvent.press(screen.getByTestId('history-purchase-p1'));
    expect(router.push).toHaveBeenCalledWith('/m/inventory/purchases/p1');
    await fireEvent.press(screen.getByTestId('supplier-edit'));
    expect(router.push).toHaveBeenCalledWith('/m/inventory/suppliers/s1/edit');
  });

  it('archive and restore a supplier', async () => {
    fakeTables(from, { suppliers: SUPPLIER(), purchases: [], stock_movements: [] });
    const alert = jest.spyOn(Alert, 'alert');
    const { unmount } = await renderWithClient(<SupplierScreen supplierId="s1" />);
    await fireEvent.press(await screen.findByTestId('supplier-archive'));
    const buttons = alert.mock.calls[0]![2]!;
    await buttons[1]!.onPress!();
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_supplier_active', {
        p_supplier_id: 's1',
        p_active: false,
      }),
    );
    unmount();

    fakeTables(from, {
      suppliers: SUPPLIER({ active: false }),
      purchases: [],
      stock_movements: [],
    });
    await renderWithClient(<SupplierScreen supplierId="s1" />);
    expect(await screen.findByTestId('supplier-archived')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('supplier-restore'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_supplier_active', {
        p_supplier_id: 's1',
        p_active: true,
      }),
    );
  });
});
