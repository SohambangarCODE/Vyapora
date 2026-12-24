import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { ITEM, OWNER } from './inventory-test-data';
import { ItemScreen } from './item-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const mv = (
  id: string,
  kind: string,
  qty: number,
  at: string,
  over: Record<string, unknown> = {},
) => ({
  id,
  kind,
  qty,
  note: null,
  unit_cost: null,
  supplier_id: null,
  purchase_id: null,
  reverses_id: null,
  created_at: `2026-12-${at}T10:00:00Z`,
  profiles: { full_name: 'Asha' },
  suppliers: null,
  ...over,
});
// Newest first, as the query orders them.
const MOVES = [
  mv('m5', 'reversal', 1, '24', { reverses_id: 'm3', note: 'Wrong item' }),
  mv('m4', 'adjustment', -0.5, '23', { note: 'Shelf count' }),
  mv('m3', 'used', -1, '22'),
  mv('m2', 'purchase', 2, '21', {
    purchase_id: 'p1',
    unit_cost: 400,
    suppliers: { name: 'Sharma Traders' },
  }),
  mv('m1', 'stock_in', 2, '20', { note: 'Opening stock' }),
];
const SUPPLIERS = [
  { id: 's1', name: 'Sharma Traders', phone: null, gstin: null, note: null, active: true },
];
const setTables = (item = ITEM({ stock_qty: 3.5 })) =>
  fakeTables(from, { items: item, stock_movements: MOVES, suppliers: SUPPLIERS });

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  setTables();
  rpc.mockResolvedValue({ data: 'new-move', error: null });
});

describe('ItemScreen', () => {
  it('shows stock, prices and reorder level, and history newest first with running balance, who and note', async () => {
    await renderWithClient(<ItemScreen itemId="i1" />);
    expect(await screen.findByTestId('item-stock')).toHaveTextContent('3.5 litre');
    expect(screen.getByTestId('item-details')).toHaveTextContent(/₹400\.00/);
    expect(await screen.findByTestId('movement-m4')).toHaveTextContent(/Count/);
    expect(screen.getByTestId('movement-m4')).toHaveTextContent(/-0\.5/);
    expect(screen.getByTestId('movement-m4')).toHaveTextContent(/Shelf count/);
    expect(screen.getByTestId('movement-m4')).toHaveTextContent(/Asha/);
    expect(screen.getByTestId('balance-m4')).toHaveTextContent('2.5');
    expect(screen.getByTestId('balance-m5')).toHaveTextContent('3.5');
    expect(screen.getByTestId('balance-m1')).toHaveTextContent('2');
    expect(screen.getByTestId('movement-m2')).toHaveTextContent(/Sharma Traders/);
    await fireEvent.press(screen.getByTestId('item-edit'));
    expect(router.push).toHaveBeenCalledWith('/m/inventory/items/i1/edit');
  });

  it('balances start from the current stock, so a cut-off history still shows the right numbers', async () => {
    // Only the two newest entries came back (older ones are beyond the page).
    fakeTables(from, {
      items: ITEM({ stock_qty: 10 }),
      stock_movements: [MOVES[1], MOVES[2]],
      suppliers: SUPPLIERS,
    });
    await renderWithClient(<ItemScreen itemId="i1" />);
    expect(await screen.findByTestId('balance-m4')).toHaveTextContent('10');
    expect(screen.getByTestId('balance-m3')).toHaveTextContent('10.5');
  });

  it('Stock in: qty, optional cost and supplier → stock_in RPC', async () => {
    await renderWithClient(<ItemScreen itemId="i1" />);
    await fireEvent.press(await screen.findByTestId('stock-in-open'));
    await fireEvent.changeText(screen.getByTestId('stock-qty'), '3');
    await fireEvent.press(await screen.findByTestId('stock-supplier-s1'));
    await fireEvent.press(screen.getByTestId('stock-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('stock_in', {
        p_item_id: 'i1',
        p_qty: 3,
        p_unit_cost: null,
        p_supplier_id: 's1',
        p_note: null,
      }),
    );
  });

  it('Stock out: picks a kind; damaged needs a note before saving', async () => {
    await renderWithClient(<ItemScreen itemId="i1" />);
    await fireEvent.press(await screen.findByTestId('stock-out-open'));
    await fireEvent.changeText(screen.getByTestId('stock-qty'), '1');
    await fireEvent.press(screen.getByTestId('stock-kind-damaged'));
    await fireEvent.press(screen.getByTestId('stock-save'));
    expect(await screen.findByText('Say what happened.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('stock-note'), 'Broken');
    await fireEvent.press(screen.getByTestId('stock-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('stock_out', {
        p_item_id: 'i1',
        p_qty: 1,
        p_kind: 'damaged',
        p_note: 'Broken',
      }),
    );
  });

  it('Count: shows the difference before saving, then count_stock with the counted quantity', async () => {
    await renderWithClient(<ItemScreen itemId="i1" />);
    await fireEvent.press(await screen.findByTestId('count-open'));
    await fireEvent.changeText(screen.getByTestId('stock-counted'), '3');
    expect(screen.getByTestId('count-diff')).toHaveTextContent('-0.5 litre');
    await fireEvent.changeText(screen.getByTestId('stock-note'), 'Shelf');
    await fireEvent.press(screen.getByTestId('stock-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('count_stock', {
        p_item_id: 'i1',
        p_counted: 3,
        p_note: 'Shelf',
      }),
    );
  });

  it('Undo shows only on eligible rows, asks for a reason, then calls undo_movement', async () => {
    await renderWithClient(<ItemScreen itemId="i1" />);
    await fireEvent.press(await screen.findByTestId('undo-m1'));
    for (const id of ['m2', 'm3', 'm4', 'm5'])
      expect(screen.queryByTestId(`undo-${id}`)).toBeNull();
    await fireEvent.press(screen.getByTestId('undo-confirm'));
    expect(rpc).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('undo-reason'), 'Typo');
    await fireEvent.press(screen.getByTestId('undo-confirm'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('undo_movement', { p_movement_id: 'm1', p_note: 'Typo' }),
    );
  });

  it('an undone row shows "Undone", and a reversal says what it undoes', async () => {
    await renderWithClient(<ItemScreen itemId="i1" />);
    expect(await screen.findByTestId('undone-m3')).toHaveTextContent('Undone');
    expect(screen.getByTestId('movement-m5')).toHaveTextContent(/Undo of 22 Dec/);
  });

  it('archived item: buttons hidden except Undo, with an "Archived" banner', async () => {
    setTables(ITEM({ stock_qty: 3.5, active: false }));
    await renderWithClient(<ItemScreen itemId="i1" />);
    expect(await screen.findByTestId('item-archived')).toBeTruthy();
    expect(screen.queryByTestId('stock-in-open')).toBeNull();
    expect(screen.queryByTestId('stock-out-open')).toBeNull();
    expect(screen.queryByTestId('count-open')).toBeNull();
    expect(await screen.findByTestId('undo-m1')).toBeTruthy();
  });

  it('a stock change offline shows the "needs a connection" message', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'TypeError: Failed to fetch' } });
    await renderWithClient(<ItemScreen itemId="i1" />);
    await fireEvent.press(await screen.findByTestId('stock-in-open'));
    await fireEvent.changeText(screen.getByTestId('stock-qty'), '3');
    await fireEvent.press(screen.getByTestId('stock-save'));
    expect(await screen.findByTestId('offline-error')).toHaveTextContent(
      'Stock changes need an internet connection. Try again when you are online.',
    );
  });

  it('negative stock asks for a recount', async () => {
    setTables(ITEM({ stock_qty: -2 }));
    await renderWithClient(<ItemScreen itemId="i1" />);
    expect(await screen.findByTestId('item-recount')).toHaveTextContent(/Count again/);
  });
});
