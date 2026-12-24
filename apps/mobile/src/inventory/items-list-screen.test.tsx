import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useState } from 'react';
import { Pressable } from 'react-native';
import * as Sharing from 'expo-sharing';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { ITEM, OWNER } from './inventory-test-data';
import { ItemsListScreen } from './items-list-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), setParams: jest.fn() } }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }));
const written: string[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  File: jest.fn().mockImplementation((dir: { uri: string }, name: string) => ({
    uri: `${dir.uri}${name}`,
    exists: false,
    create: jest.fn(),
    write: jest.fn((text: string) => written.push(text)),
  })),
}));

const from = supabase.from as jest.Mock;
const ITEMS = [
  ITEM(),
  ITEM({
    id: 'i2',
    name: 'Brake pad',
    unit: 'pcs',
    sku: 'BP-1',
    stock_qty: 4,
    reorder_level: 0,
    cost_price: 150,
    is_low: false,
    item_categories: null,
  }),
  ITEM({ id: 'i3', name: 'Coolant', stock_qty: -2, cost_price: 100, is_low: true }),
];
let itemsQuery: ReturnType<typeof fakeQuery>;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  written.length = 0;
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  itemsQuery = fakeQuery(ITEMS);
  from.mockImplementation((t: string) => (t === 'items' ? itemsQuery : fakeQuery([])));
});

describe('ItemsListScreen', () => {
  it('lists items with stock and unit, a red low marker, and "Count again" for negative stock', async () => {
    await renderWithClient(<ItemsListScreen />);
    expect(await screen.findByTestId('item-row-i1')).toHaveTextContent(/Engine oil/);
    expect(screen.getByTestId('item-row-i1')).toHaveTextContent(/2\.5 litre/);
    expect(screen.getByTestId('low-i1')).toBeTruthy();
    expect(screen.queryByTestId('low-i2')).toBeNull();
    expect(screen.getByTestId('recount-i3')).toHaveTextContent('Count again');
    expect(itemsQuery.eq).toHaveBeenCalledWith('active', true);
  });

  it('search filters by name or SKU', async () => {
    await renderWithClient(<ItemsListScreen />);
    await screen.findByTestId('item-row-i1');
    await fireEvent.changeText(screen.getByTestId('items-search'), 'bp-');
    expect(screen.queryByTestId('item-row-i1')).toBeNull();
    expect(screen.getByTestId('item-row-i2')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('items-search'), 'cool');
    expect(screen.getByTestId('item-row-i3')).toBeTruthy();
    expect(screen.queryByTestId('item-row-i2')).toBeNull();
  });

  it('filter chips All / Low stock / Archived change the query', async () => {
    await renderWithClient(<ItemsListScreen />);
    await screen.findByTestId('item-row-i1');
    await fireEvent.press(screen.getByTestId('items-filter-low'));
    await waitFor(() => expect(itemsQuery.eq).toHaveBeenCalledWith('is_low', true));
    await fireEvent.press(screen.getByTestId('items-filter-archived'));
    await waitFor(() => expect(itemsQuery.eq).toHaveBeenCalledWith('active', false));
  });

  it('opens on the low-stock filter when asked', async () => {
    await renderWithClient(<ItemsListScreen initialFilter="low" />);
    await screen.findByTestId('item-row-i1');
    expect(itemsQuery.eq).toHaveBeenCalledWith('is_low', true);
  });

  it('switches to Low stock whenever the low-stock card is tapped, even when already open', async () => {
    function Host() {
      const [f, setF] = useState<'low' | undefined>(undefined);
      return (
        <>
          <Pressable testID="go-low" onPress={() => setF('low')} />
          <ItemsListScreen initialFilter={f} />
        </>
      );
    }
    await renderWithClient(<Host />);
    await screen.findByTestId('item-row-i1');
    expect(itemsQuery.eq).not.toHaveBeenCalledWith('is_low', true);
    await fireEvent.press(screen.getByTestId('go-low'));
    await waitFor(() => expect(itemsQuery.eq).toHaveBeenCalledWith('is_low', true));
    // The param is cleared, so the next tap on the card works again.
    expect(router.setParams).toHaveBeenCalledWith({ filter: undefined });
  });

  it('loads every item past the 1,000-row page, so the stock value counts them all', async () => {
    const many = Array.from({ length: 1000 }, (_, i) =>
      ITEM({
        id: `p${i}`,
        name: `Part ${i}`,
        stock_qty: 1,
        cost_price: 1,
        is_low: false,
        item_categories: null,
      }),
    );
    const page1 = fakeQuery(many);
    const page2 = fakeQuery([
      ITEM({ id: 'last', name: 'Zinc', stock_qty: 1, cost_price: 1, is_low: false }),
    ]);
    const pages = [page1, page2];
    from.mockImplementation((t: string) =>
      t === 'items' ? (pages.shift() ?? fakeQuery([])) : fakeQuery([]),
    );
    await renderWithClient(<ItemsListScreen />);
    expect(await screen.findByTestId('stock-value')).toHaveTextContent(/₹1,001\.00/);
    expect(page1.range).toHaveBeenCalledWith(0, 999);
    expect(page2.range).toHaveBeenCalledWith(1000, 1999);
  });

  it('shows the stock value of active items in the header', async () => {
    await renderWithClient(<ItemsListScreen />);
    // 2.5 × 400 + 4 × 150 (+ negative stock counts 0) = 1,600
    expect(await screen.findByTestId('stock-value')).toHaveTextContent(/₹1,600\.00/);
  });

  it('Export CSV shares the inventory CSV', async () => {
    await renderWithClient(<ItemsListScreen />);
    await fireEvent.press(await screen.findByTestId('items-export'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
    expect(written[0]).toMatch(
      /^Name,Category,Unit,SKU,Stock,Reorder level,Cost price,Sale price,Stock value\n/,
    );
    expect(written[0]).toContain('Engine oil,Fluids,l,EO-5W30,2.5,5,400.00,450.00,1000.00');
  });

  it('opens an item, and adds one', async () => {
    await renderWithClient(<ItemsListScreen />);
    await fireEvent.press(await screen.findByTestId('item-row-i2'));
    expect(router.push).toHaveBeenCalledWith('/m/inventory/items/i2');
    await fireEvent.press(screen.getByTestId('items-add'));
    expect(router.push).toHaveBeenCalledWith('/m/inventory/items/new');
  });

  it('is empty-state friendly', async () => {
    itemsQuery = fakeQuery([]);
    await renderWithClient(<ItemsListScreen />);
    expect(await screen.findByTestId('items-empty')).toBeTruthy();
    expect(screen.queryByTestId('items-export')).toBeNull();
  });
});
