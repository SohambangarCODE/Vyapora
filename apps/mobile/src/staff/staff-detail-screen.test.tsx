import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert, Share } from 'react-native';
import { formatMoney } from '@vyapora/payroll';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { StaffDetailScreen } from './staff-detail-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const MODULES = [{ module_key: 'staff' }, { module_key: 'attendance' }, { module_key: 'payroll' }];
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
  fakeTables(supabase.from as jest.Mock, { staff: STAFF, business_modules: MODULES });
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
    expect(rpc).not.toHaveBeenCalledWith('set_staff_active', expect.anything());
    const buttons = alert.mock.calls[0]![2]!;
    await buttons.find((b) => b.style === 'destructive')!.onPress!();
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('set_staff_active', { p_staff_id: 's3', p_active: false }));
  });
});

describe('StaffDetailScreen — advances', () => {
  const balances = (rows: { staff_id: string; outstanding: number; open_count: number }[], canPayroll = true) =>
    rpc.mockImplementation(async (fn: string) => {
      if (fn === 'staff_advance_balances') return { data: rows, error: null };
      if (fn === 'can_payroll') return { data: canPayroll, error: null };
      return { data: null, error: null };
    });

  it('staff detail shows the balance and advance buttons only with payroll access', async () => {
    balances([{ staff_id: 's3', outstanding: 2500, open_count: 1 }]);
    await renderWithClient(<StaffDetailScreen staffId="s3" />);
    expect(await screen.findByText(i18n.t('payroll.advanceBalance', { amount: formatMoney(2500) }))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('give-advance'));
    expect(router.push).toHaveBeenCalledWith('/m/staff/s3/advance');
    await fireEvent.press(screen.getByTestId('view-advances'));
    expect(router.push).toHaveBeenCalledWith('/m/staff/s3/advances');
  });

  it('a manager without payroll access sees no balance and no advance buttons', async () => {
    balances([{ staff_id: 's3', outstanding: 2500, open_count: 1 }], false);
    (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'manager', staffId: null });
    await renderWithClient(<StaffDetailScreen staffId="s3" />);
    await screen.findByText('New Nikhil');
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('can_payroll', { p_business_id: 'biz-1' }));
    expect(screen.queryByTestId('give-advance')).toBeNull();
    expect(rpc).not.toHaveBeenCalledWith('staff_advance_balances', expect.anything());
  });

  it('deactivating someone with a balance warns about it', async () => {
    balances([{ staff_id: 's3', outstanding: 2500, open_count: 1 }]);
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    alert.mockClear();
    await renderWithClient(<StaffDetailScreen staffId="s3" />);
    await screen.findByText(i18n.t('payroll.advanceBalance', { amount: formatMoney(2500) }));
    await fireEvent.press(screen.getByTestId('deactivate-staff'));
    expect(alert.mock.calls[0]![1]).toContain(i18n.t('advances.stillOutstanding', { amount: formatMoney(2500) }));
  });
});

describe('StaffDetailScreen — payroll access', () => {
  const MANAGER = {
    ...STAFF,
    user_id: 'u-9',
    memberships: [{ id: 'm-9', role: 'manager', status: 'active', payroll_access: false }],
  };

  it('the owner can switch payroll access for a manager; nobody else sees the switch', async () => {
    fakeTables(supabase.from as jest.Mock, { staff: MANAGER, business_modules: MODULES });
    rpc.mockResolvedValue({ data: null, error: null });
    await renderWithClient(<StaffDetailScreen staffId="s3" />);
    const toggle = await screen.findByTestId('payroll-access');
    expect(toggle.props.value).toBe(false);
    expect(screen.getByText(i18n.t('payroll.access'))).toBeTruthy();
    await fireEvent(toggle, 'valueChange', true);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_payroll_access', {
        p_membership_id: 'm-9',
        p_allow: true,
      }),
    );
  });

  it('a staff member (not a manager) has no payroll access switch', async () => {
    fakeTables(supabase.from as jest.Mock, {
      staff: {
        ...MANAGER,
        memberships: [{ id: 'm-9', role: 'staff', status: 'active', payroll_access: false }],
      },
      business_modules: MODULES,
    });
    rpc.mockResolvedValue({ data: null, error: null });
    await renderWithClient(<StaffDetailScreen staffId="s3" />);
    await screen.findByTestId('toggle-role');
    expect(screen.queryByTestId('payroll-access')).toBeNull();
  });

  it('a manager looking at another manager sees no payroll access switch', async () => {
    fakeTables(supabase.from as jest.Mock, { staff: MANAGER, business_modules: MODULES });
    (useActiveBusiness as jest.Mock).mockReturnValue({
      id: 'biz-1',
      name: 'Glow Salon',
      role: 'manager',
      staffId: 's1',
    });
    rpc.mockResolvedValue({ data: true, error: null });
    await renderWithClient(<StaffDetailScreen staffId="s3" />);
    await screen.findByText(MANAGER.name);
    expect(screen.queryByTestId('payroll-access')).toBeNull();
  });
});
