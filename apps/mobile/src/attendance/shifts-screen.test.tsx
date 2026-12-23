import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { ShiftsScreen } from './shifts-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));

const SHIFT = {
  id: 'sh1', name: 'General', start_time: '09:00:00', end_time: '18:00:00', grace_minutes: 10, break_minutes: 60,
  min_full_day_minutes: 360, min_half_day_minutes: 180, weekly_off: [0], is_default: true,
};

beforeAll(() => initI18n('en'));

describe('ShiftsScreen', () => {
  it('owner changes the start time and weekly off, and the shift is saved', async () => {
    (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'owner', staffId: null });
    const q = fakeQuery([SHIFT]);
    (supabase.from as jest.Mock).mockReturnValue(q);
    await renderWithClient(<ShiftsScreen />);
    await fireEvent.press(await screen.findByTestId('edit-shift-sh1'));
    await fireEvent.changeText(screen.getByTestId('shift-start'), '10:00');
    await fireEvent.press(screen.getByTestId('weekday-2'));
    await fireEvent.press(screen.getByTestId('save-shift'));
    await waitFor(() =>
      expect(q.update).toHaveBeenCalledWith({
        name: 'General', start_time: '10:00', end_time: '18:00', grace_minutes: 10, break_minutes: 60,
        min_full_day_minutes: 360, min_half_day_minutes: 180, weekly_off: [0, 2],
      }),
    );
    expect(q.eq).toHaveBeenCalledWith('id', 'sh1');
  });

  it('managers see shifts but cannot edit them', async () => {
    (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'manager', staffId: null });
    (supabase.from as jest.Mock).mockReturnValue(fakeQuery([SHIFT]));
    await renderWithClient(<ShiftsScreen />);
    await screen.findByText(/General/);
    expect(screen.queryByTestId('edit-shift-sh1')).toBeNull();
  });
});
