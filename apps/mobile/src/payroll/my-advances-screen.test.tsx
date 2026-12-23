import { formatMoney } from '@vyapora/payroll';
import { screen, within } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { MyAdvancesScreen } from './my-advances-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));

const tx = (kind: string, amount: number, on_date: string) => ({
  id: `${kind}-${on_date}`,
  kind,
  amount,
  on_date,
  note: null,
  payslip_id: null,
});

beforeAll(() => initI18n('en'));
beforeEach(() => {
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role: 'staff',
    staffId: 's2',
  });
  fakeTables(supabase.from as jest.Mock, {
    staff_advances: [
      {
        id: 'a1',
        staff_id: 's2',
        amount: 3000,
        given_on: '2026-01-05',
        paid_via: 'cash',
        note: 'Rent',
        recovery_mode: 'instalment',
        instalment_amount: 1000,
        start_month: '2026-01-01',
        status: 'active',
        void_reason: null,
        slip_path: null,
        advance_transactions: [
          tx('recovery', 1000, '2026-01-31'),
          tx('repayment', 500, '2026-02-10'),
        ],
      },
    ],
  });
});

describe('MyAdvancesScreen', () => {
  it("my advances shows the balance and each advance's history", async () => {
    await renderWithClient(<MyAdvancesScreen />);
    expect(await screen.findByTestId('advances-balance')).toHaveTextContent(
      i18n.t('advances.balance', { amount: formatMoney(1500) }),
    );
    const card = screen.getByTestId('advance-a1');
    expect(
      within(card).getByText(
        `2026-01-31 · ${i18n.t('advances.tx.recovery')} · ${formatMoney(1000)}`,
      ),
    ).toBeTruthy();
    expect(
      within(card).getByText(
        `2026-02-10 · ${i18n.t('advances.tx.repayment')} · ${formatMoney(500)}`,
      ),
    ).toBeTruthy();
    expect(screen.getByText(i18n.t('advances.mine'))).toBeTruthy();
    // Read-only for the worker.
    expect(screen.queryByTestId('record-repayment')).toBeNull();
    expect(screen.queryByTestId('void-a1')).toBeNull();
  });
});
