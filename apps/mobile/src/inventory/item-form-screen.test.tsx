import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { ITEM, OWNER } from './inventory-test-data';
import { ItemFormScreen } from './item-form-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), replace: jest.fn() } }));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const CATEGORIES = [
  { id: 'c1', name: 'Fluids' },
  { id: 'c2', name: 'Spares' },
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  fakeTables(from, { item_categories: CATEGORIES, items: ITEM(), stock_movements: [] });
  rpc.mockImplementation(async (fn: string) =>
    fn === 'save_item'
      ? { data: 'new-item', error: null }
      : fn === 'save_category'
        ? { data: 'c9', error: null }
        : { data: null, error: null },
  );
});

describe('ItemFormScreen', () => {
  it('adds an item with opening stock; the RPC gets the numbers and the chosen unit', async () => {
    await renderWithClient(<ItemFormScreen />);
    await fireEvent.changeText(await screen.findByTestId('item-name'), ' Engine oil ');
    await fireEvent.press(screen.getByTestId('item-unit-l'));
    await fireEvent.press(await screen.findByTestId('item-category-c1'));
    await fireEvent.changeText(screen.getByTestId('item-cost'), '400');
    await fireEvent.changeText(screen.getByTestId('item-reorder'), '5');
    await fireEvent.changeText(screen.getByTestId('item-opening'), '12.5');
    await fireEvent.press(screen.getByTestId('item-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_item', {
        p_business_id: 'biz-1',
        p_item_id: null,
        p_name: 'Engine oil',
        p_category_id: 'c1',
        p_unit: 'l',
        p_sku: null,
        p_cost_price: 400,
        p_sale_price: null,
        p_reorder_level: 5,
        p_opening_qty: 12.5,
        p_gst_rate: 0,
        p_hsn: null,
      }),
    );
    expect(router.replace).toHaveBeenCalledWith('/m/inventory/items/new-item');
  });

  it('decimal keypad only for decimal units', async () => {
    await renderWithClient(<ItemFormScreen />);
    expect((await screen.findByTestId('item-opening')).props.keyboardType).toBe('number-pad');
    await fireEvent.press(screen.getByTestId('item-unit-kg'));
    expect(screen.getByTestId('item-opening').props.keyboardType).toBe('decimal-pad');
  });

  it('shows ITEM_NAME_TAKEN and SKU_TAKEN as field errors', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'ITEM_NAME_TAKEN' } });
    await renderWithClient(<ItemFormScreen />);
    await fireEvent.changeText(await screen.findByTestId('item-name'), 'Oil');
    await fireEvent.press(screen.getByTestId('item-save'));
    expect(await screen.findByText('You already have an item with this name.')).toBeTruthy();
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'SKU_TAKEN' } });
    await fireEvent.press(screen.getByTestId('item-save'));
    expect(await screen.findByText('Another item already uses this SKU.')).toBeTruthy();
  });

  it('edit hides opening stock and locks the unit when the item has movements', async () => {
    fakeTables(from, {
      item_categories: CATEGORIES,
      items: ITEM(),
      stock_movements: [{ id: 'm1' }],
    });
    await renderWithClient(<ItemFormScreen itemId="i1" />);
    expect(await screen.findByDisplayValue('Engine oil')).toBeTruthy();
    expect(screen.queryByTestId('item-opening')).toBeNull();
    expect(await screen.findByTestId('item-unit-locked')).toHaveTextContent(/litre/);
    expect(screen.queryByTestId('item-unit-kg')).toBeNull();
    await fireEvent.press(screen.getByTestId('item-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'save_item',
        expect.objectContaining({ p_item_id: 'i1', p_unit: 'l', p_opening_qty: null }),
      ),
    );
    expect(router.back).toHaveBeenCalled();
  });

  it('creates a category inline', async () => {
    await renderWithClient(<ItemFormScreen />);
    await fireEvent.press(await screen.findByTestId('item-category-new'));
    await fireEvent.changeText(screen.getByTestId('category-name'), 'Filters');
    await fireEvent.press(screen.getByTestId('category-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_category', {
        p_business_id: 'biz-1',
        p_category_id: null,
        p_name: 'Filters',
      }),
    );
  });

  it('renames and deletes a category from the category picker; CATEGORY_IN_USE shown', async () => {
    await renderWithClient(<ItemFormScreen />);
    await fireEvent.press(await screen.findByTestId('item-category-manage'));
    await fireEvent.press(screen.getByTestId('category-rename-c2'));
    await fireEvent.changeText(screen.getByTestId('category-name'), 'Spare parts');
    await fireEvent.press(screen.getByTestId('category-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_category', {
        p_business_id: 'biz-1',
        p_category_id: 'c2',
        p_name: 'Spare parts',
      }),
    );
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'CATEGORY_IN_USE' } });
    await fireEvent.press(screen.getByTestId('category-delete-c1'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('delete_category', { p_category_id: 'c1' }),
    );
    expect(await screen.findByText('Items still use this category.')).toBeTruthy();
  });

  it('archive asks to confirm and calls set_item_active false', async () => {
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    await renderWithClient(<ItemFormScreen itemId="i1" />);
    await fireEvent.press(await screen.findByTestId('item-archive'));
    expect(alert).toHaveBeenCalled();
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_item_active', { p_item_id: 'i1', p_active: false }),
    );
  });

  it('shows GST rate chips and HSN only when the business charges GST, and sends them', async () => {
    fakeTables(from, {
      item_categories: CATEGORIES,
      items: ITEM({ gst_rate: 5, hsn: '2710' }),
      stock_movements: [],
      businesses: { charge_gst: true, gstin: '27ABCDE1234F1Z5' },
    });
    await renderWithClient(<ItemFormScreen itemId="i1" />);
    await waitFor(() => expect(screen.getByTestId('item-hsn').props.value).toBe('2710'));
    expect(screen.getByTestId('item-gst-5').props.accessibilityState).toMatchObject({
      selected: true,
    });
    await fireEvent.press(screen.getByTestId('item-gst-18'));
    await fireEvent.changeText(screen.getByTestId('item-hsn'), '27101980');
    await fireEvent.press(screen.getByTestId('item-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'save_item',
        expect.objectContaining({ p_item_id: 'i1', p_gst_rate: 18, p_hsn: '27101980' }),
      ),
    );
  });

  it("keeps an item's GST rate when the business does not charge GST", async () => {
    fakeTables(from, {
      item_categories: CATEGORIES,
      items: ITEM({ gst_rate: 18, hsn: '2710' }),
      stock_movements: [],
    });
    await renderWithClient(<ItemFormScreen itemId="i1" />);
    await waitFor(() => expect(screen.getByTestId('item-name').props.value).toBe('Engine oil'));
    expect(screen.queryByTestId('item-gst-18')).toBeNull();
    expect(screen.queryByTestId('item-hsn')).toBeNull();
    await fireEvent.press(screen.getByTestId('item-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'save_item',
        expect.objectContaining({ p_gst_rate: 18, p_hsn: '2710' }),
      ),
    );
  });

  it('refuses a blank name before calling the server', async () => {
    await renderWithClient(<ItemFormScreen />);
    await fireEvent.press(await screen.findByTestId('item-save'));
    expect(await screen.findByText('Enter a name (up to 80 letters).')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('save_item', expect.anything());
  });
});
