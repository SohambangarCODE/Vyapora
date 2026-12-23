import { formatMoney } from '@vyapora/payroll';
import { lastMonths, toLocalDateString } from '@vyapora/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { PayrollHomeScreen } from './payroll-home-screen';
import { monthLabel } from './use-payroll';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const MODULES = [{ module_key: 'staff' }, { module_key: 'attendance' }, { module_key: 'payroll' }];
const months = lastMonths(toLocalDateString(), 6);

const asRole = (role: string) =>
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role,
    staffId: null,
  });
const rpcs = (canPayroll = true) =>
  rpc.mockImplementation(async (fn: string) => {
    if (fn === 'payroll_months') {
      return {
        data: [
          { month: months[0], status: 'draft', staff_count: 3, net_total: 45000, paid_count: 0 },
          {
            month: months[1],
            status: 'finalized',
            staff_count: 3,
            net_total: 61250.5,
            paid_count: 2,
          },
        ],
        error: null,
      };
    }
    if (fn === 'can_payroll') return { data: canPayroll, error: null };
    return { data: null, error: null };
  });

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  fakeTables(supabase.from as jest.Mock, {
    business_modules: MODULES,
    businesses: { settings: {} },
  });
});

describe('PayrollHomeScreen', () => {
  it('home lists only finished months, with status and totals', async () => {
    asRole('owner');
    rpcs();
    await renderWithClient(<PayrollHomeScreen />);
    const draft = await screen.findByTestId(`month-${months[0]}`);
    expect(within(draft).getByText(monthLabel(months[0]!, 'en'))).toBeTruthy();
    expect(within(draft).getByText(i18n.t('payroll.draft'), { exact: false })).toBeTruthy();
    const done = await screen.findByTestId(`month-${months[1]}`);
    expect(within(done).getByText(formatMoney(61250.5), { exact: false })).toBeTruthy();
    expect(
      within(done).getByText(i18n.t('payroll.paidCount', { paid: 2, total: 3 }), { exact: false }),
    ).toBeTruthy();
    expect(
      within(screen.getByTestId(`month-${months[2]}`)).getByText(i18n.t('payroll.notStarted'), {
        exact: false,
      }),
    ).toBeTruthy();
    expect(screen.queryByTestId(`month-${toLocalDateString().slice(0, 7)}-01`)).toBeNull();
    await fireEvent.press(draft);
    expect(router.push).toHaveBeenCalledWith(`/m/payroll/${months[0]}`);
  });

  it('a manager without payroll access sees the ask-the-owner message', async () => {
    asRole('manager');
    rpcs(false);
    await renderWithClient(<PayrollHomeScreen />);
    expect(await screen.findByText(i18n.t('payroll.noAccess'))).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('payroll_months', expect.anything());
  });

  it('period setting saves 26', async () => {
    asRole('owner');
    rpcs();
    await renderWithClient(<PayrollHomeScreen />);
    await fireEvent.press(await screen.findByTestId('period-26'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_payroll_settings', {
        p_business_id: 'biz-1',
        p_period_days: 26,
      }),
    );
  });

  it('a manager with payroll access does not see the period setting', async () => {
    asRole('manager');
    rpcs(true);
    await renderWithClient(<PayrollHomeScreen />);
    await screen.findByTestId(`month-${months[0]}`);
    expect(screen.queryByTestId('period-26')).toBeNull();
  });
});
