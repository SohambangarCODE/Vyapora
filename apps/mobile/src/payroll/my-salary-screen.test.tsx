import { formatMoney } from '@vyapora/payroll';
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { MyPayslipScreen, MySalaryScreen } from './my-salary-screen';
import { RUN } from './payroll-test-data';
import { sharePayslip } from './share-payslip';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock('./share-payslip', () => ({ sharePayslip: jest.fn(async () => undefined) }));

const base = RUN.payslips[1]!;
const PAYSLIPS = [
  { ...base, id: 'p-feb', month: '2026-02-01', net: 1800, paid_at: null, paid_via: null },
  { ...base, id: 'p-jan', month: '2026-01-01', paid_at: '2026-02-01', paid_via: 'upi' },
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role: 'staff',
    staffId: 's2',
  });
  fakeTables(supabase.from as jest.Mock, {
    payslips: PAYSLIPS,
    businesses: { name: 'Glow Salon', address: 'MG Road' },
  });
});

describe('MySalaryScreen', () => {
  it('a worker sees their finalized payslips with net and paid status', async () => {
    await renderWithClient(<MySalaryScreen />);
    const feb = await screen.findByTestId('my-payslip-p-feb');
    expect(within(feb).getByText('February 2026')).toBeTruthy();
    expect(within(feb).getByText(formatMoney(1800))).toBeTruthy();
    expect(within(feb).getByText(i18n.t('payroll.unpaid'))).toBeTruthy();
    const jan = screen.getByTestId('my-payslip-p-jan');
    expect(
      within(jan).getByText(
        i18n.t('payroll.paidOn', { date: '2026-02-01', via: i18n.t('payroll.paidVia.upi') }),
      ),
    ).toBeTruthy();
    // Newest month first.
    const order = screen.getAllByTestId(/^my-payslip-/).map((n) => n.props.testID);
    expect(order).toEqual(['my-payslip-p-feb', 'my-payslip-p-jan']);
    const from = supabase.from as jest.Mock;
    expect(from).toHaveBeenCalledWith('payslips');

    await fireEvent.press(feb);
    expect(router.push).toHaveBeenCalledWith('/m/payroll/mine/p-feb');
    await fireEvent.press(screen.getByTestId('my-advances'));
    expect(router.push).toHaveBeenCalledWith('/m/payroll/mine/advances');
  });

  it('shows an empty message with no payslips', async () => {
    fakeTables(supabase.from as jest.Mock, { payslips: [] });
    await renderWithClient(<MySalaryScreen />);
    expect(await screen.findByText(i18n.t('payroll.noPayslips'))).toBeTruthy();
  });
});

describe('MyPayslipScreen', () => {
  it('opening one shows the lines and can share it as PDF', async () => {
    await renderWithClient(<MyPayslipScreen payslipId="p-jan" />);
    expect(await screen.findByTestId('view-line-base')).toBeTruthy();
    expect(screen.getByTestId('view-line-advance')).toBeTruthy();
    expect(screen.getByTestId('view-net')).toHaveTextContent(formatMoney(1500));
    await fireEvent.press(screen.getByTestId('share-my-payslip'));
    await waitFor(() => expect(sharePayslip).toHaveBeenCalled());
    const [html, fileName] = (sharePayslip as jest.Mock).mock.calls[0]!;
    expect(html).toContain('Glow Salon');
    expect(html).toContain('Ravi Kumar');
    expect(fileName).toBe('payslip-2026-01-ravi-kumar.pdf');
  });
});
