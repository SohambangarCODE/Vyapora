import { toLocalDateString } from '@vyapora/shared';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { useEnabledModules } from '@/business/use-enabled-modules';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { OWNER } from './billing-test-data';
import { BillingTodayCard } from './billing-today-card';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('@/business/use-enabled-modules', () => ({ useEnabledModules: jest.fn() }));
jest.mock('expo-router', () => ({ router: { navigate: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const mods = (...keys: string[]) => keys.map((key) => ({ key }));

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  (useEnabledModules as jest.Mock).mockReturnValue(mods('invoices', 'reports'));
  rpc.mockResolvedValue({ data: { sales: 1250.5, owed_now: 4000 }, error: null });
});

describe('BillingTodayCard', () => {
  it('shows "Today ₹X · Owed ₹Y" and opens the invoices list', async () => {
    await renderWithClient(<BillingTodayCard />);
    const card = await screen.findByTestId('billing-today-card');
    expect(card).toHaveTextContent(/Today ₹1,250\.50 · Owed ₹4,000\.00/);
    const today = toLocalDateString();
    expect(rpc).toHaveBeenCalledWith('sales_report', {
      p_business_id: 'biz-1',
      p_from: today,
      p_to: today,
    });
    await fireEvent.press(card);
    expect(router.navigate).toHaveBeenCalledWith('/m/invoices');
  });

  it('is hidden for staff', async () => {
    (useActiveBusiness as jest.Mock).mockReturnValue({ ...OWNER, role: 'staff' });
    await renderWithClient(<BillingTodayCard />);
    await act(async () => {});
    expect(screen.queryByTestId('billing-today-card')).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('is hidden when invoices are off', async () => {
    (useEnabledModules as jest.Mock).mockReturnValue(mods('inventory', 'reports'));
    await renderWithClient(<BillingTodayCard />);
    await act(async () => {});
    expect(screen.queryByTestId('billing-today-card')).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('is hidden when the report is refused (reports module off)', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'NOT_ALLOWED' } });
    await renderWithClient(<BillingTodayCard />);
    await waitFor(() => expect(rpc).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByTestId('billing-today-card')).toBeNull();
  });
  it('stays hidden without asking when reports are off', async () => {
    (useEnabledModules as jest.Mock).mockReturnValue(mods('invoices', 'customers'));
    await renderWithClient(<BillingTodayCard />);
    await act(async () => {});
    expect(screen.queryByTestId('billing-today-card')).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
