import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { toLocalDateString } from '@vyapora/shared';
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
});
