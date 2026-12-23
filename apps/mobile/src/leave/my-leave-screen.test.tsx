import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { MyLeaveScreen } from './my-leave-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const REQUESTS = [
  { id: 'r1', from_date: '2027-01-05', to_date: '2027-01-06', status: 'pending', reason: 'Trip', decision_note: null, leave_type: { name: 'Casual' } },
  { id: 'r2', from_date: '2026-11-10', to_date: '2026-11-10', status: 'rejected', reason: null, decision_note: 'Busy day', leave_type: { name: 'Sick' } },
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation(async (fn: string) =>
    fn === 'leave_balances'
      ? { data: [{ leave_type_id: 't1', name: 'Casual', paid: true, annual_quota: 12, used: 3 }, { leave_type_id: 't3', name: 'Unpaid', paid: false, annual_quota: null, used: 1 }], error: null }
      : { data: null, error: null },
  );
  fakeTables(supabase.from as jest.Mock, { leave_requests: REQUESTS });
  (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'staff', staffId: 'staff-1' });
});

describe('MyLeaveScreen', () => {
  it('shows balances and lets a pending request be cancelled', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderWithClient(<MyLeaveScreen />);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('leave_balances', { p_staff_id: 'staff-1' }));
    expect(await screen.findByText(i18n.t('leave.balance', { left: 9, quota: 12 }))).toBeTruthy();
    expect(screen.getByText(i18n.t('leave.usedOnly', { used: 1 }))).toBeTruthy();
    expect(within(screen.getByTestId('request-r2')).getByText(/Busy day/)).toBeTruthy();
    expect(screen.queryByTestId('cancel-r2')).toBeNull();

    await fireEvent.press(screen.getByTestId('cancel-r1'));
    expect(rpc).not.toHaveBeenCalledWith('cancel_leave', expect.anything());
    const buttons = alert.mock.calls[0]![2]!;
    await buttons.find((b) => b.style === 'destructive')!.onPress!();
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('cancel_leave', { p_request_id: 'r1' }));
  });
});
