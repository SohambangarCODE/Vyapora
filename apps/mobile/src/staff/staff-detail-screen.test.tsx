import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, Share } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { StaffDetailScreen } from './staff-detail-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const STAFF = {
  id: 's3', business_id: 'biz-1', name: 'New Nikhil', phone: '98765 43210', designation: 'Helper', join_date: '2026-12-01',
  active: true, user_id: null,
  shift: { id: 'shift-1', name: 'General', start_time: '09:00:00', end_time: '18:00:00' },
  staff_pay: { pay_type: 'monthly', base_rate: 15000, ot_rate: null, commission_pct: null },
  memberships: [], invites: [],
};

beforeAll(() => initI18n('en'));
beforeEach(() => {
  rpc.mockReset();
  fakeTables(supabase.from as jest.Mock, { staff: STAFF });
  (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'owner', staffId: null });
});

describe('StaffDetailScreen', () => {
  it('creating an invite shows the code and shares the invite message', async () => {
    rpc.mockResolvedValue({ data: 'K7P2QX', error: null });
    const share = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await renderWithClient(<StaffDetailScreen staffId="s3" />);
    await fireEvent.press(await screen.findByTestId('create-invite'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('create_invite', { p_staff_id: 's3', p_role: 'staff' }));
    expect(await screen.findByText('K7P2QX')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('share-invite'));
    const message = share.mock.calls[0]![0] as { message: string };
    expect(message.message).toContain('Glow Salon');
    expect(message.message).toContain('K7P2QX');
  });

  it('deactivating asks for confirmation first', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    rpc.mockResolvedValue({ data: null, error: null });
    await renderWithClient(<StaffDetailScreen staffId="s3" />);
    await fireEvent.press(await screen.findByTestId('deactivate-staff'));
    expect(alert).toHaveBeenCalled();
    expect(rpc).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0]![2]!;
    await buttons.find((b) => b.style === 'destructive')!.onPress!();
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('set_staff_active', { p_staff_id: 's3', p_active: false }));
  });
});
