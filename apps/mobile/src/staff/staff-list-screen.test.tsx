import { formatMoney } from '@vyapora/payroll';
import { screen, within } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { StaffListScreen } from './staff-list-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const future = new Date(Date.now() + 3 * 86400_000).toISOString();
const STAFF = [
  { id: 's1', name: 'Joined Jay', designation: 'Mechanic', phone: null, active: true, user_id: 'u1', invites: [] },
  { id: 's2', name: 'Invited Isha', designation: null, phone: null, active: true, user_id: null, invites: [{ code: 'K7P2QX', used_at: null, expires_at: future }] },
  { id: 's3', name: 'New Nikhil', designation: null, phone: null, active: true, user_id: null, invites: [] },
  { id: 's4', name: 'Gone Gita', designation: null, phone: null, active: false, user_id: null, invites: [] },
];

beforeAll(() => initI18n('en'));
const MODULES = [{ module_key: 'staff' }, { module_key: 'attendance' }, { module_key: 'payroll' }];
beforeEach(() => fakeTables(supabase.from as jest.Mock, { staff: STAFF, business_modules: MODULES }));

const asRole = (role: string) => (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role, staffId: null });

describe('StaffListScreen', () => {
  it('shows the right badge for joined, invited, not invited and inactive staff', async () => {
    asRole('owner');
    await renderWithClient(<StaffListScreen />);
    const badge = async (id: string) => within(await screen.findByTestId(`staff-row-${id}`)).getByTestId('staff-badge');
    expect(await badge('s1')).toHaveTextContent(i18n.t('staff.badge.joined'));
    expect(await badge('s2')).toHaveTextContent(i18n.t('staff.badge.invited'));
    expect(await badge('s3')).toHaveTextContent(i18n.t('staff.badge.notInvited'));
    expect(await badge('s4')).toHaveTextContent(i18n.t('staff.badge.inactive'));
    expect(screen.getByTestId('add-staff')).toBeTruthy();
  });

  it('managers do not see Add staff', async () => {
    asRole('manager');
    await renderWithClient(<StaffListScreen />);
    await screen.findByTestId('staff-row-s1');
    expect(screen.queryByTestId('add-staff')).toBeNull();
  });
});

describe('StaffListScreen — advances', () => {
  it('the staff list shows the advance badge', async () => {
    asRole('owner');
    (supabase.rpc as jest.Mock).mockImplementation(async (fn: string) =>
      fn === 'staff_advance_balances' ? { data: [{ staff_id: 's1', outstanding: 1200, open_count: 2 }], error: null } : { data: null, error: null },
    );
    await renderWithClient(<StaffListScreen />);
    expect(await screen.findByTestId('advance-badge-s1')).toHaveTextContent(i18n.t('advances.badge', { amount: formatMoney(1200) }));
    expect(screen.queryByTestId('advance-badge-s2')).toBeNull();
  });
});
