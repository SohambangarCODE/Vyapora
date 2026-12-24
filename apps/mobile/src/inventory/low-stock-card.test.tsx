import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery, fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { OWNER } from './inventory-test-data';
import { LowStockCard } from './low-stock-card';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));

const from = supabase.from as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
});

describe('LowStockCard', () => {
  it('shows "3 items low on stock" and opens the low filter', async () => {
    const q = fakeQuery([{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    from.mockImplementation((t: string) => (t === 'items' ? q : fakeQuery([])));
    await renderWithClient(<LowStockCard />);
    const card = await screen.findByTestId('low-stock-card');
    expect(card).toHaveTextContent(/^3 items low on stock/);
    expect(q.eq).toHaveBeenCalledWith('is_low', true);
    expect(q.eq).toHaveBeenCalledWith('active', true);
    await fireEvent.press(card);
    expect(router.navigate).toHaveBeenCalledWith('/m/inventory?filter=low');
  });

  it('is hidden when nothing is low', async () => {
    fakeTables(from, { items: [] });
    await renderWithClient(<LowStockCard />);
    await waitFor(() => expect(from).toHaveBeenCalledWith('items'));
    await act(async () => {});
    expect(screen.queryByTestId('low-stock-card')).toBeNull();
  });
});
