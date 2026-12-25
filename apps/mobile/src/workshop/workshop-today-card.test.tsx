import { fireEvent, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { WorkshopTodayCard } from './workshop-today-card';
import { OWNER, STAFF } from './workshop-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('@/business/use-enabled-modules', () => ({ useEnabledModules: jest.fn() }));
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));

const from = supabase.from as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  (useEnabledModules as jest.Mock).mockReturnValue([{ key: 'workshop' }]);
});

describe('WorkshopTodayCard', () => {
  it('counts cars in the workshop, ready and overdue, and opens the board', async () => {
    from.mockReturnValue(
      fakeQuery([
        { status: 'open', promised_at: null, needs_ok: 0 },
        { status: 'in_progress', promised_at: '2026-01-01T10:00:00Z', needs_ok: 1 },
        { status: 'ready', promised_at: '2999-01-01T10:00:00Z', needs_ok: 0 },
      ]),
    );
    await renderWithClient(<WorkshopTodayCard />);
    const card = await screen.findByTestId('workshop-today-card');
    expect(card).toHaveTextContent(/In workshop 3 · Ready 1 · Overdue 1/);
    await fireEvent.press(card);
    expect(router.navigate).toHaveBeenCalledWith('/m/workshop');
  });

  it('is hidden for staff', async () => {
    from.mockReturnValue(fakeQuery([]));
    (useActiveBusiness as jest.Mock).mockReturnValue(STAFF);
    await renderWithClient(<WorkshopTodayCard />);
    expect(screen.queryByTestId('workshop-today-card')).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });

  it('is hidden when the workshop module is off', async () => {
    (useEnabledModules as jest.Mock).mockReturnValue([{ key: 'invoices' }]);
    await renderWithClient(<WorkshopTodayCard />);
    expect(screen.queryByTestId('workshop-today-card')).toBeNull();
    expect(from).not.toHaveBeenCalled();
  });
});
