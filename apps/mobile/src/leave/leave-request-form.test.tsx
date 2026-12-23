import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { LeaveRequestForm } from './leave-request-form';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));

const rpc = supabase.rpc as jest.Mock;
const CASUAL = '0b6f8a1e-3c1d-4b8e-9a51-2f6d1c7e9a10';
const TYPES = [
  { id: CASUAL, name: 'Casual', paid: true, annual_quota: 12, active: true },
  { id: '1c7f9b2f-4d2e-4c9f-8b62-3a7e2d8f0b21', name: 'Unpaid', paid: false, annual_quota: null, active: true },
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  rpc.mockReset();
  fakeTables(supabase.from as jest.Mock, { leave_types: TYPES });
  (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'staff', staffId: 'staff-1' });
});

const fill = async () => {
  await fireEvent.press(await screen.findByTestId(`leave-type-${CASUAL}`));
  await fireEvent.changeText(screen.getByTestId('leave-from'), '2026-12-28');
  await fireEvent.changeText(screen.getByTestId('leave-to'), '2026-12-29');
  await fireEvent.changeText(screen.getByTestId('leave-reason'), 'Sister’s wedding');
};

describe('LeaveRequestForm', () => {
  it('submits the request', async () => {
    rpc.mockImplementation(async (fn: string) => (fn === 'leave_days' ? { data: 2, error: null } : { data: 'req-1', error: null }));
    await renderWithClient(<LeaveRequestForm />);
    await fill();
    expect(await screen.findByText(i18n.t('leave.dayCount', { count: 2 }))).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('leave_days', { p_staff_id: 'staff-1', p_from: '2026-12-28', p_to: '2026-12-29' });
    await fireEvent.press(screen.getByTestId('submit-leave'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('request_leave', {
        p_business_id: 'biz-1', p_leave_type_id: CASUAL, p_from: '2026-12-28', p_to: '2026-12-29', p_reason: 'Sister’s wedding',
      }),
    );
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it('shows the overlap message', async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === 'leave_days' ? { data: 2, error: null } : { data: null, error: { message: 'LEAVE_OVERLAP' } },
    );
    await renderWithClient(<LeaveRequestForm />);
    await fill();
    await fireEvent.press(screen.getByTestId('submit-leave'));
    expect(await screen.findByText(i18n.t('errors.leaveOverlap'))).toBeTruthy();
  });
});
