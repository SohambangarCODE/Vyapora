import { formatMoney } from '@vyapora/payroll';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { INPUTS, JAN, RUN } from './payroll-test-data';
import { PayslipEditScreen } from './payslip-edit-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const MODULES = [{ module_key: 'staff' }, { module_key: 'attendance' }, { module_key: 'payroll' }];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role: 'owner',
    staffId: null,
  });
  fakeTables(supabase.from as jest.Mock, { business_modules: MODULES, payroll_runs: RUN });
  rpc.mockImplementation(async (fn: string) => {
    if (fn === 'payroll_inputs') return { data: INPUTS, error: null };
    if (fn === 'save_payroll_draft') return { data: 'run-1', error: null };
    if (fn === 'staff_advance_balances')
      return { data: [{ staff_id: 's2', outstanding: 500, open_count: 1 }], error: null };
    return { data: null, error: null };
  });
});

describe('PayslipEditScreen', () => {
  it('editing a line needs a note, marks it edited and updates the totals', async () => {
    await renderWithClient(<PayslipEditScreen month={JAN} staffId="s1" />);
    await fireEvent.press(await screen.findByTestId('edit-base'));
    await fireEvent.changeText(screen.getByTestId('line-amount'), '30000');
    expect(screen.getByTestId('note-save')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('note-input'), 'Left early twice');
    await fireEvent.press(screen.getByTestId('note-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_payroll_draft', {
        p_business_id: 'biz-1',
        p_month: JAN,
        p_fingerprint: 'fp-1',
        p_payslips: [
          {
            staffId: 's1',
            lines: [{ code: 'base', amount: 30000, note: 'Left early twice', edited: true }],
            days: RUN.payslips[0]!.breakdown.days,
          },
          {
            staffId: 's2',
            lines: RUN.payslips[1]!.breakdown.lines,
            days: RUN.payslips[1]!.breakdown.days,
          },
        ],
      }),
    );
  });

  it('shows the outstanding advance balance and the totals', async () => {
    await renderWithClient(<PayslipEditScreen month={JAN} staffId="s2" />);
    expect(
      await screen.findByText(i18n.t('payroll.advanceBalance', { amount: formatMoney(500) })),
    ).toBeTruthy();
    expect(screen.getByTestId('payslip-net')).toHaveTextContent(formatMoney(1500), {
      exact: false,
    });
  });

  it('an advance line above the outstanding is refused on the form', async () => {
    await renderWithClient(<PayslipEditScreen month={JAN} staffId="s2" />);
    await screen.findByText(i18n.t('payroll.advanceBalance', { amount: formatMoney(500) }));
    await fireEvent.press(screen.getByTestId('edit-advance'));
    await fireEvent.changeText(screen.getByTestId('line-amount'), '600');
    await fireEvent.changeText(screen.getByTestId('note-input'), 'Take more');
    await fireEvent.press(screen.getByTestId('note-save'));
    expect(await screen.findByText(i18n.t('errors.advanceRecoveryTooHigh'))).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('save_payroll_draft', expect.anything());
  });

  it('a draft that went stale is not re-saved with the edit', async () => {
    rpc.mockImplementation(async (fn: string) => {
      if (fn === 'payroll_inputs') return { data: { ...INPUTS, fingerprint: 'fp-2' }, error: null };
      if (fn === 'staff_advance_balances') return { data: [], error: null };
      return { data: null, error: null };
    });
    await renderWithClient(<PayslipEditScreen month={JAN} staffId="s1" />);
    await fireEvent.press(await screen.findByTestId('edit-base'));
    await fireEvent.changeText(screen.getByTestId('line-amount'), '30000');
    await fireEvent.changeText(screen.getByTestId('note-input'), 'x');
    await fireEvent.press(screen.getByTestId('note-save'));
    expect(await screen.findByText(i18n.t('errors.payrollStale'))).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('save_payroll_draft', expect.anything());
  });

  it('a hand-edited advance amount says which advance it comes from', async () => {
    await renderWithClient(<PayslipEditScreen month={JAN} staffId="s2" />);
    await screen.findByText(i18n.t('payroll.advanceBalance', { amount: formatMoney(500) }));
    await fireEvent.press(screen.getByTestId('edit-advance'));
    await fireEvent.changeText(screen.getByTestId('line-amount'), '300');
    await fireEvent.changeText(screen.getByTestId('note-input'), 'Asked to pay less');
    await fireEvent.press(screen.getByTestId('note-save'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_payroll_draft', expect.anything()));
    const call = rpc.mock.calls.find((c) => c[0] === 'save_payroll_draft')!;
    const s2 = call[1].p_payslips.find((p: { staffId: string }) => p.staffId === 's2');
    expect(s2.lines.find((l: { code: string }) => l.code === 'advance')).toEqual({
      code: 'advance',
      amount: 300,
      note: 'Asked to pay less',
      edited: true,
      allocations: [{ advanceId: 'a1', amount: 300 }],
    });
  });

  it('editing one of two fines leaves the other fine as it was', async () => {
    const run = structuredClone(RUN);
    run.payslips[0]!.breakdown.lines = [
      { code: 'base', amount: 31000, note: null },
      { code: 'fine', amount: 100, note: 'Late' },
      { code: 'fine', amount: 200, note: 'Broke a mirror' },
    ] as never;
    fakeTables(supabase.from as jest.Mock, { business_modules: MODULES, payroll_runs: run });
    await renderWithClient(<PayslipEditScreen month={JAN} staffId="s1" />);
    await fireEvent.press(await screen.findByTestId('edit-fine-2'));
    await fireEvent.changeText(screen.getByTestId('line-amount'), '150');
    await fireEvent.changeText(screen.getByTestId('note-input'), 'Half the cost');
    await fireEvent.press(screen.getByTestId('note-save'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_payroll_draft', expect.anything()));
    const call = rpc.mock.calls.find((c) => c[0] === 'save_payroll_draft')!;
    expect(call[1].p_payslips[0].lines).toEqual([
      { code: 'base', amount: 31000, note: null },
      { code: 'fine', amount: 100, note: 'Late' },
      { code: 'fine', amount: 150, note: 'Half the cost', edited: true },
    ]);
  });
});
