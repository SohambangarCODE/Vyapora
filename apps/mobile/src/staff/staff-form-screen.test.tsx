import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { addMonths, monthStart, toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { StaffFormScreen } from './staff-form-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { replace: jest.fn(), back: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const SHIFTS = [{ id: 'shift-1', name: 'General', start_time: '09:00:00', end_time: '18:00:00', is_default: true }];
const asRole = (role: string) => (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role, staffId: null });

beforeAll(() => initI18n('en'));
beforeEach(() => {
  rpc.mockReset();
  fakeTables(supabase.from as jest.Mock, { shifts: SHIFTS });
});

const fill = async () => {
  await fireEvent.changeText(screen.getByTestId('staff-name'), 'Asha Patil');
  await fireEvent.changeText(screen.getByTestId('staff-phone'), '98765 43210');
  await fireEvent.changeText(screen.getByTestId('staff-base-rate'), '15000');
};

describe('StaffFormScreen', () => {
  it('creates staff with the exact RPC arguments', async () => {
    asRole('owner');
    rpc.mockResolvedValue({ data: 'staff-9', error: null });
    await renderWithClient(<StaffFormScreen />);
    await fill();
    await fireEvent.press(screen.getByTestId('pay-type-daily'));
    await fireEvent.press(screen.getByTestId('save-staff'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('create_staff', {
        p_business_id: 'biz-1',
        p_name: 'Asha Patil',
        p_phone: '98765 43210',
        p_designation: undefined,
        p_join_date: toLocalDateString(),
        p_shift_id: undefined,
        p_pay_type: 'daily',
        p_base_rate: 15000,
        p_ot_rate: undefined,
        p_commission_pct: undefined,
      }),
    );
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/m/staff/staff-9'));
  });

  it('shows the plan-limit message', async () => {
    asRole('owner');
    rpc.mockResolvedValue({ data: null, error: { message: 'PLAN_LIMIT_STAFF' } });
    await renderWithClient(<StaffFormScreen />);
    await fill();
    await fireEvent.press(screen.getByTestId('save-staff'));
    expect(await screen.findByText(i18n.t('errors.planLimitStaff'))).toBeTruthy();
  });

  it('hides pay fields from managers', async () => {
    asRole('manager');
    await renderWithClient(<StaffFormScreen />);
    expect(screen.queryByTestId('staff-base-rate')).toBeNull();
  });

  describe('editing pay', () => {
    const EXISTING = {
      id: 's3', business_id: 'biz-1', name: 'Asha Patil', phone: null, designation: null, join_date: '2025-06-15',
      active: true, left_on: null, user_id: null, shift_id: 'shift-1',
      shift: { id: 'shift-1', name: 'General', start_time: '09:00:00', end_time: '18:00:00' },
      staff_pay: { pay_type: 'monthly', base_rate: 15000, ot_rate: null, commission_pct: null },
      memberships: [], invites: [],
    };
    const thisMonth = monthStart(toLocalDateString());

    beforeEach(() => {
      asRole('owner');
      rpc.mockResolvedValue({ data: null, error: null });
      fakeTables(supabase.from as jest.Mock, { shifts: SHIFTS, staff: EXISTING });
    });

    it('changing the pay asks from which month it applies and sends that month', async () => {
      await renderWithClient(<StaffFormScreen staffId="s3" />);
      await waitFor(() => expect(screen.getByTestId('staff-base-rate').props.value).toBe('15000'));
      expect(screen.queryByTestId('pay-from-last')).toBeNull();
      await fireEvent.changeText(screen.getByTestId('staff-base-rate'), '18000');
      expect(screen.getByText(i18n.t('staff.payFrom'))).toBeTruthy();
      await fireEvent.press(screen.getByTestId('pay-from-last'));
      await fireEvent.press(screen.getByTestId('save-staff'));
      await waitFor(() =>
        expect(rpc).toHaveBeenCalledWith(
          'update_staff',
          expect.objectContaining({ p_staff_id: 's3', p_base_rate: 18000, p_pay_from: addMonths(thisMonth, -1) }),
        ),
      );
    });

    it('without a pay change no month is asked and none is sent', async () => {
      await renderWithClient(<StaffFormScreen staffId="s3" />);
      await waitFor(() => expect(screen.getByTestId('staff-base-rate').props.value).toBe('15000'));
      await fireEvent.changeText(screen.getByTestId('staff-phone'), '98765 43210');
      expect(screen.queryByTestId('pay-from-this')).toBeNull();
      await fireEvent.press(screen.getByTestId('save-staff'));
      await waitFor(() =>
        expect(rpc).toHaveBeenCalledWith('update_staff', expect.objectContaining({ p_phone: '98765 43210', p_pay_from: null })),
      );
    });
  });
});
