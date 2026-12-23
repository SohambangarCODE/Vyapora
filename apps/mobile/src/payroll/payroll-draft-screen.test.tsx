import { computePayroll, formatMoney } from '@vyapora/payroll';
import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { PayrollDraftScreen } from './payroll-draft-screen';
import { sharePayslip } from './share-payslip';
import { INPUTS, JAN, RUN } from './payroll-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), back: jest.fn() } }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));
jest.mock('./share-payslip', () => ({ sharePayslip: jest.fn(async () => undefined) }));

const rpc = supabase.rpc as jest.Mock;
const MODULES = [{ module_key: 'staff' }, { module_key: 'attendance' }, { module_key: 'payroll' }];
const tables = (run: unknown) =>
  fakeTables(supabase.from as jest.Mock, {
    business_modules: MODULES,
    payroll_runs: run,
    staff_adjustments: [],
    staff: [],
    businesses: { name: 'Glow Salon', address: null },
  });
const finalized = () => ({ ...structuredClone(RUN), status: 'finalized' as const });

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role: 'owner',
    staffId: null,
  });
  rpc.mockImplementation(async (fn: string) => {
    if (fn === 'payroll_inputs') return { data: INPUTS, error: null };
    if (fn === 'save_payroll_draft') return { data: 'run-1', error: null };
    return { data: null, error: null };
  });
});

const payload = () =>
  computePayroll(INPUTS).map((d) => ({ staffId: d.staffId, lines: d.lines, days: d.days }));

describe('PayrollDraftScreen', () => {
  it('work out salary fetches inputs, runs the engine and saves the draft', async () => {
    tables(null);
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    await fireEvent.press(await screen.findByTestId('work-out'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_payroll_draft', {
        p_business_id: 'biz-1',
        p_month: JAN,
        p_payslips: payload(),
        p_fingerprint: 'fp-1',
      }),
    );
    expect(rpc).toHaveBeenCalledWith('payroll_inputs', { p_business_id: 'biz-1', p_month: JAN });
  });

  it("the draft shows each person's paid days and net, and the total", async () => {
    tables(RUN);
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    expect(await screen.findByTestId('payroll-total')).toHaveTextContent(formatMoney(32500), {
      exact: false,
    });
    const asha = screen.getByTestId('payslip-s1');
    expect(within(asha).getByText('Asha Patil')).toBeTruthy();
    expect(
      within(asha).getByText(i18n.t('payroll.paidDays', { days: 31 }), { exact: false }),
    ).toBeTruthy();
    expect(within(asha).getByText(formatMoney(31000), { exact: false })).toBeTruthy();
    await fireEvent.press(asha);
    expect(router.push).toHaveBeenCalledWith(`/m/payroll/${JAN}/s1`);
  });

  it('recalculate warns when edited lines would be replaced', async () => {
    const edited = structuredClone(RUN);
    edited.payslips[0]!.breakdown.lines[0] = {
      code: 'base',
      amount: 30000,
      note: 'late',
      edited: true,
    } as never;
    tables(edited);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    await fireEvent.press(await screen.findByTestId('recalculate'));
    expect(alert).toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalledWith('payroll_inputs', expect.anything());
    await alert.mock.calls[0]![2]!.find((b) => b.style === 'destructive')!.onPress!();
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'save_payroll_draft',
        expect.objectContaining({ p_payslips: payload() }),
      ),
    );
  });

  it('recalculate without edits saves straight away', async () => {
    tables(RUN);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    alert.mockClear();
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    await fireEvent.press(await screen.findByTestId('recalculate'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_payroll_draft', expect.anything()));
    expect(alert).not.toHaveBeenCalled();
  });

  it('adding a bonus recalculates the draft', async () => {
    tables(RUN);
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    await fireEvent.press(await screen.findByTestId('add-adjustment'));
    await fireEvent.press(screen.getByTestId('adjustment-staff-s1'));
    await fireEvent.press(screen.getByTestId('adjustment-kind-bonus'));
    await fireEvent.changeText(screen.getByTestId('adjustment-amount'), '1000');
    await fireEvent.changeText(screen.getByTestId('adjustment-note'), 'Diwali');
    await fireEvent.press(screen.getByTestId('save-adjustment'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('add_adjustment', {
        p_staff_id: 's1',
        p_month: JAN,
        p_kind: 'bonus',
        p_amount: 1000,
        p_note: 'Diwali',
      }),
    );
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_payroll_draft', expect.anything()));
  });

  it('adding a bonus when someone has hand edits asks first and names whose edits are lost', async () => {
    const edited = structuredClone(RUN);
    edited.payslips[1]!.breakdown.lines[1] = {
      code: 'advance',
      amount: 300,
      note: 'less',
      edited: true,
    } as never;
    tables(edited);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    alert.mockClear();
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    await fireEvent.press(await screen.findByTestId('add-adjustment'));
    await fireEvent.press(screen.getByTestId('adjustment-staff-s1'));
    await fireEvent.press(screen.getByTestId('adjustment-kind-bonus'));
    await fireEvent.changeText(screen.getByTestId('adjustment-amount'), '1000');
    await fireEvent.press(screen.getByTestId('save-adjustment'));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    expect(alert.mock.calls[0]![1]).toBe(
      i18n.t('payroll.recalculateBody', { names: 'Ravi Kumar' }),
    );
    expect(rpc).not.toHaveBeenCalledWith('add_adjustment', expect.anything());
    await alert.mock.calls[0]![2]!.find((b) => b.style === 'destructive')!.onPress!();
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('add_adjustment', expect.anything()));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_payroll_draft', expect.anything()));
  });

  it('the stale-draft recalculate also warns before replacing hand edits', async () => {
    const edited = structuredClone(RUN);
    edited.payslips[0]!.breakdown.lines[0] = {
      code: 'base',
      amount: 30000,
      note: 'late',
      edited: true,
    } as never;
    tables(edited);
    rpc.mockImplementation(async (fn: string) => {
      if (fn === 'finalize_payroll') return { data: null, error: { message: 'PAYROLL_STALE' } };
      if (fn === 'payroll_inputs') return { data: INPUTS, error: null };
      return { data: null, error: null };
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    alert.mockClear();
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    await fireEvent.press(await screen.findByTestId('finalize'));
    await alert.mock.calls[0]![2]!.find((b) => b.text === i18n.t('payroll.finalize'))!.onPress!();
    await fireEvent.press(await screen.findByTestId('stale-recalculate'));
    expect(alert).toHaveBeenCalledTimes(2);
    expect(alert.mock.calls[1]![1]).toBe(
      i18n.t('payroll.recalculateBody', { names: 'Asha Patil' }),
    );
    expect(rpc).not.toHaveBeenCalledWith('payroll_inputs', expect.anything());
  });

  it('a month that is not over cannot be worked out', async () => {
    tables(null);
    const month = `${new Date().getFullYear() + 1}-01-01`;
    await renderWithClient(<PayrollDraftScreen month={month} />);
    expect(await screen.findByText(i18n.t('errors.payrollMonthNotOver'))).toBeTruthy();
    expect(screen.queryByTestId('work-out')).toBeNull();
  });
});

describe('PayrollDraftScreen — finalize, paid, unlock', () => {
  it('finalize confirms first; a stale draft offers recalculate', async () => {
    tables(RUN);
    rpc.mockImplementation(async (fn: string) => {
      if (fn === 'finalize_payroll') return { data: null, error: { message: 'PAYROLL_STALE' } };
      if (fn === 'payroll_inputs') return { data: INPUTS, error: null };
      if (fn === 'save_payroll_draft') return { data: 'run-1', error: null };
      return { data: null, error: null };
    });
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    alert.mockClear();
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    await fireEvent.press(await screen.findByTestId('finalize'));
    expect(alert.mock.calls[0]![0]).toBe(
      i18n.t('payroll.finalizeTitle', { month: 'January 2026' }),
    );
    expect(rpc).not.toHaveBeenCalledWith('finalize_payroll', expect.anything());
    await alert.mock.calls[0]![2]!.find((b) => b.text === i18n.t('payroll.finalize'))!.onPress!();
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('finalize_payroll', { p_run_id: 'run-1' }),
    );
    expect(await screen.findByText(i18n.t('errors.payrollStale'))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('stale-recalculate'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_payroll_draft', expect.anything()));
  });

  it('a finalized run offers share and mark paid; paid count updates', async () => {
    let run = finalized();
    tables(run);
    rpc.mockImplementation(async (fn: string) => {
      if (fn === 'mark_payslip_paid') {
        run = finalized();
        run.payslips[0] = { ...run.payslips[0]!, paid_at: '2026-02-01', paid_via: 'upi' } as never;
        tables(run);
      }
      return { data: null, error: null };
    });
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    expect(await screen.findByTestId('paid-summary')).toHaveTextContent(
      i18n.t('payroll.paidCount', { paid: 0, total: 2 }),
    );
    expect(screen.queryByTestId('finalize')).toBeNull();
    expect(screen.queryByTestId('recalculate')).toBeNull();

    await fireEvent.press(screen.getByTestId('share-s1'));
    await waitFor(() => expect(sharePayslip).toHaveBeenCalled());
    const [html, fileName] = (sharePayslip as jest.Mock).mock.calls[0]!;
    expect(html).toContain('Asha Patil');
    expect(fileName).toMatch(/\.pdf$/);

    await fireEvent.press(screen.getByTestId('paid-s1'));
    await fireEvent.changeText(screen.getByTestId('paid-date'), '2026-02-01');
    await fireEvent.press(screen.getByTestId('paid-via-upi'));
    await fireEvent.press(screen.getByTestId('save-paid'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('mark_payslip_paid', {
        p_payslip_id: 'p1',
        p_paid_on: '2026-02-01',
        p_paid_via: 'upi',
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('paid-summary')).toHaveTextContent(
        i18n.t('payroll.paidCount', { paid: 1, total: 2 }),
      ),
    );

    await fireEvent.press(screen.getByTestId('paid-s1'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('mark_payslip_paid', {
        p_payslip_id: 'p1',
        p_paid_on: null,
        p_paid_via: null,
      }),
    );
  });

  it('unlock is shown to the owner only and asks for a reason', async () => {
    tables(finalized());
    rpc.mockResolvedValue({ data: null, error: null });
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    await fireEvent.press(await screen.findByTestId('unlock'));
    expect(screen.getByTestId('note-save')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('note-input'), 'Wrong bonus');
    await fireEvent.press(screen.getByTestId('note-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('unlock_payroll', {
        p_run_id: 'run-1',
        p_reason: 'Wrong bonus',
      }),
    );
  });

  it('a manager with payroll access sees everything except Unlock', async () => {
    (useActiveBusiness as jest.Mock).mockReturnValue({
      id: 'biz-1',
      name: 'Glow Salon',
      role: 'manager',
      staffId: null,
    });
    tables(finalized());
    rpc.mockImplementation(async (fn: string) => ({
      data: fn === 'can_payroll' ? true : null,
      error: null,
    }));
    await renderWithClient(<PayrollDraftScreen month={JAN} />);
    expect(await screen.findByTestId('share-s1')).toBeTruthy();
    expect(screen.getByTestId('paid-s1')).toBeTruthy();
    expect(screen.queryByTestId('unlock')).toBeNull();
  });
});
