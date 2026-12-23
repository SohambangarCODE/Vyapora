import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { MyAttendanceScreen } from './my-attendance-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));

const rpc = supabase.rpc as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role: 'staff',
    staffId: 'staff-1',
  });
  rpc.mockResolvedValue({
    data: [
      {
        on_date: '2026-12-02',
        status: 'present',
        first_in: '2026-12-02T03:40:00Z',
        last_out: '2026-12-02T12:45:00Z',
        worked_minutes: 485,
        late_minutes: 10,
        flags: [],
      },
      {
        on_date: '2026-12-01',
        status: 'absent',
        first_in: null,
        last_out: null,
        worked_minutes: 0,
        late_minutes: 0,
        flags: [],
      },
    ],
    error: null,
  });
});

describe('MyAttendanceScreen', () => {
  it('lists days with status, times and worked hours for the chosen month', async () => {
    await renderWithClient(<MyAttendanceScreen initialMonth="2026-12-01" />);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('my_attendance', {
        p_business_id: 'biz-1',
        p_month: '2026-12-01',
      }),
    );
    const day = within(await screen.findByTestId('day-2026-12-02'));
    expect(day.getByText(i18n.t('attendance.status.present'))).toBeTruthy();
    expect(day.getByText('8:05')).toBeTruthy();
    expect(day.getByText(i18n.t('attendance.lateBy', { minutes: 10 }))).toBeTruthy();
    expect(
      within(screen.getByTestId('day-2026-12-01')).getByText(i18n.t('attendance.status.absent')),
    ).toBeTruthy();

    await fireEvent.press(screen.getByTestId('prev-month'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('my_attendance', {
        p_business_id: 'biz-1',
        p_month: '2026-11-01',
      }),
    );
  });
});
