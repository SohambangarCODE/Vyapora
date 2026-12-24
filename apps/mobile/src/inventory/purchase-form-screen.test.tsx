import { toLocalDateString } from '@vyapora/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { ITEM, OWNER } from './inventory-test-data';
import { PurchaseFormScreen } from './purchase-form-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const ITEMS = [
  ITEM({ id: 'i1', name: 'Engine oil', unit: 'l', cost_price: 400 }),
  ITEM({ id: 'i2', name: 'Brake pad', unit: 'pcs', cost_price: null }),
  ITEM({ id: 'i3', name: 'Old filter', unit: 'pcs', active: false }),
];
const SUPPLIERS = [
  { id: 's1', name: 'Sharma Traders', phone: null, gstin: null, note: null, active: true },
];
let itemsQuery: ReturnType<typeof fakeQuery>;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  itemsQuery = fakeQuery(ITEMS);
  from.mockImplementation((t: string) =>
    t === 'items' ? itemsQuery : fakeQuery(t === 'suppliers' ? SUPPLIERS : []),
  );
  rpc.mockResolvedValue({ data: 'p-new', error: null });
});

async function addLine(itemId: string, qty: string, cost: string, index: number) {
  await fireEvent.press(screen.getByTestId('purchase-add-line'));
  await fireEvent.press(await screen.findByTestId(`pick-item-${itemId}`));
  await fireEvent.changeText(screen.getByTestId(`line-qty-${index}`), qty);
  await fireEvent.changeText(screen.getByTestId(`line-cost-${index}`), cost);
}

describe('PurchaseFormScreen', () => {
  it('adds lines with the item picker and shows a running total', async () => {
    await renderWithClient(<PurchaseFormScreen />);
    await addLine('i1', '10', '40.50', 0);
    await addLine('i2', '2.5', '100', 1);
    expect(screen.getByTestId('purchase-total')).toHaveTextContent('₹655.00');
    await fireEvent.press(screen.getByTestId('line-remove-0'));
    expect(screen.getByTestId('purchase-total')).toHaveTextContent('₹250.00');
  });

  it("starts a line's cost at the item's cost price", async () => {
    await renderWithClient(<PurchaseFormScreen />);
    await fireEvent.press(await screen.findByTestId('purchase-add-line'));
    await fireEvent.press(await screen.findByTestId('pick-item-i1'));
    expect(screen.getByTestId('line-cost-0').props.value).toBe('400');
  });

  it('saves through create_purchase with p_lines as item_id/qty/unit_cost', async () => {
    await renderWithClient(<PurchaseFormScreen />);
    await fireEvent.press(await screen.findByTestId('purchase-supplier-s1'));
    await fireEvent.changeText(screen.getByTestId('purchase-bill-no'), 'B-17');
    await addLine('i1', '10', '40.50', 0);
    await addLine('i2', '2.5', '100', 1);
    await fireEvent.press(screen.getByTestId('purchase-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('create_purchase', {
        p_business_id: 'biz-1',
        p_supplier_id: 's1',
        p_bill_no: 'B-17',
        p_bill_date: toLocalDateString(),
        p_note: null,
        p_lines: [
          { item_id: 'i1', qty: 10, unit_cost: 40.5 },
          { item_id: 'i2', qty: 2.5, unit_cost: 100 },
        ],
      }),
    );
    expect(router.replace).toHaveBeenCalledWith('/m/inventory/purchases/p-new');
  });

  it('refuses a future bill date and an empty purchase', async () => {
    await renderWithClient(<PurchaseFormScreen />);
    await fireEvent.press(await screen.findByTestId('purchase-save'));
    expect(await screen.findByText('Add at least one item (up to 100).')).toBeTruthy();
    await addLine('i1', '1', '10', 0);
    await fireEvent.changeText(screen.getByTestId('purchase-date'), '2099-01-01');
    await fireEvent.press(screen.getByTestId('purchase-save'));
    expect(await screen.findByText("The bill date can't be in the future.")).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('an archived item is not offered in the picker', async () => {
    await renderWithClient(<PurchaseFormScreen />);
    await fireEvent.press(await screen.findByTestId('purchase-add-line'));
    expect(await screen.findByTestId('pick-item-i1')).toBeTruthy();
    expect(screen.queryByTestId('pick-item-i3')).toBeNull();
    expect(itemsQuery.eq).toHaveBeenCalledWith('active', true);
  });

  it('the picker searches by name', async () => {
    await renderWithClient(<PurchaseFormScreen />);
    await fireEvent.press(await screen.findByTestId('purchase-add-line'));
    await fireEvent.changeText(await screen.findByTestId('pick-item-search'), 'brake');
    expect(screen.queryByTestId('pick-item-i1')).toBeNull();
    expect(screen.getByTestId('pick-item-i2')).toBeTruthy();
  });
});
