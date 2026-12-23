import { fireEvent, screen, waitFor, within } from '@testing-library/react-native';
import { toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { AttendanceBoardScreen } from './attendance-board-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const row = (id: string, status: string, over: Record<string, unknown> = {}) => ({
  staff_id: id, name: `Worker ${id}`, designation: null, status, first_in: null, last_out: null,
  worked_minutes: 0, late_minutes: 0, flagged_count: 0, overridden: false, ...over,
});
const BOARD = [
  row('a', 'in', { first_in: '2026-12-23T03:35:00Z', late_minutes: 5, flagged_count: 1 }),
  row('b', 'out', { first_in: '2026-12-23T03:25:00Z', last_out: '2026-12-23T12:30:00Z' }),
  row('c', 'absent'),
  row('d', 'not_in_yet'),
  row('e', 'leave'),
];
const withShop = (lat: number | null) =>
  fakeTables(supabase.from as jest.Mock, {
    businesses: { name: 'Glow Salon', lat, lng: lat === null ? null : 73.8567, geofence_radius_m: 150, timezone: 'Asia/Kolkata' },
  });

beforeAll(() => initI18n('en'));
beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: BOARD, error: null });
  withShop(18.5204);
  (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'owner', staffId: null });
});

describe('AttendanceBoardScreen', () => {
  it('summarises in, late, absent and flagged', async () => {
    await renderWithClient(<AttendanceBoardScreen />);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('attendance_board', { p_business_id: 'biz-1', p_date: toLocalDateString() }));
    // The summary renders with zeros first; wait for the board data, not just the box.
    await waitFor(() => expect(within(screen.getByTestId('summary-in')).getByText('2')).toBeTruthy());
    expect(within(screen.getByTestId('summary-late')).getByText('1')).toBeTruthy();
    expect(within(screen.getByTestId('summary-absent')).getByText('1')).toBeTruthy();
    expect(within(screen.getByTestId('summary-leave')).getByText('1')).toBeTruthy();
    expect(within(screen.getByTestId('summary-flagged')).getByText('1')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('board-row-a'));
    expect(router.push).toHaveBeenCalledWith(`/m/attendance/a/${toLocalDateString()}`);
  });

  it('shows not_in_yet as "Not in yet"', async () => {
    await renderWithClient(<AttendanceBoardScreen />);
    expect(within(await screen.findByTestId('board-row-d')).getByText(i18n.t('attendance.status.not_in_yet'))).toBeTruthy();
  });

  it('without a shop location shows the set-location banner', async () => {
    withShop(null);
    await renderWithClient(<AttendanceBoardScreen />);
    await fireEvent.press(await screen.findByTestId('set-location-banner'));
    expect(router.push).toHaveBeenCalledWith('/m/attendance/shop-location');
  });

  it('cannot go past today', async () => {
    await renderWithClient(<AttendanceBoardScreen />);
    await screen.findByTestId('board-row-a');
    expect(screen.getByTestId('next-day')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('prev-day'));
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('attendance_board', { p_business_id: 'biz-1', p_date: toLocalDateString(yesterday) }));
    expect(screen.getByTestId('next-day')).not.toBeDisabled();
  });
});
