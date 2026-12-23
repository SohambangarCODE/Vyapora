import { formatMoney } from '@vyapora/payroll';
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { AdvancesList } from './advances-list';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), push: jest.fn() } }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));

const rpc = supabase.rpc as jest.Mock;
const tx = (kind: string, amount: number, on_date: string) => ({
  id: `${kind}-${amount}`,
  kind,
  amount,
  on_date,
  note: null,
  payslip_id: null,
});
const ADVANCES = [
  {
    id: 'a2',
    staff_id: 's1',
    amount: 3000,
    given_on: '2026-02-10',
    paid_via: 'cash',
    note: null,
    recovery_mode: 'instalment',
    instalment_amount: 1000,
    start_month: '2026-02-01',
    status: 'active',
    void_reason: null,
    slip_path: null,
    advance_transactions: [tx('recovery', 1000, '2026-02-28')],
  },
  {
    id: 'a1',
    staff_id: 's1',
    amount: 500,
    given_on: '2026-02-01',
    paid_via: 'upi',
    note: 'Bus fare',
    recovery_mode: 'full',
    instalment_amount: null,
    start_month: '2026-02-01',
    status: 'active',
    void_reason: null,
    slip_path: null,
    advance_transactions: [],
  },
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  fakeTables(supabase.from as jest.Mock, {
    staff_advances: ADVANCES,
    staff: { id: 's1', name: 'Ravi Kumar' },
  });
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role: 'owner',
    staffId: null,
  });
});

describe('AdvancesList', () => {
  it('shows each advance with its outstanding amount, transactions and the total balance', async () => {
    await renderWithClient(<AdvancesList staffId="s1" />);
    const a2 = await screen.findByTestId('advance-a2');
    expect(
      within(a2).getByText(i18n.t('advances.outstanding', { amount: formatMoney(2000) })),
    ).toBeTruthy();
    expect(within(a2).getByText(i18n.t('advances.tx.recovery'), { exact: false })).toBeTruthy();
    expect(screen.getByTestId('advances-balance')).toHaveTextContent(
      i18n.t('advances.balance', { amount: formatMoney(2500) }),
    );
  });

  it('repayment above the balance shows the friendly error', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'REPAYMENT_TOO_HIGH' } });
    await renderWithClient(<AdvancesList staffId="s1" />);
    await fireEvent.press(await screen.findByTestId('record-repayment'));
    await fireEvent.changeText(screen.getByTestId('repayment-amount'), '9000');
    await fireEvent.press(screen.getByTestId('save-repayment'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'record_repayment',
        expect.objectContaining({ p_staff_id: 's1', p_amount: 9000 }),
      ),
    );
    expect(await screen.findByText(i18n.t('errors.repaymentTooHigh'))).toBeTruthy();
  });

  it('void asks for a reason and is offered only without recoveries', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await renderWithClient(<AdvancesList staffId="s1" />);
    await screen.findByTestId('advance-a2');
    expect(screen.queryByTestId('void-a2')).toBeNull();
    await fireEvent.press(screen.getByTestId('void-a1'));
    expect(screen.getByTestId('note-save')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('note-input'), 'Entered twice');
    await fireEvent.press(screen.getByTestId('note-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('void_advance', {
        p_advance_id: 'a1',
        p_reason: 'Entered twice',
      }),
    );
  });
});
