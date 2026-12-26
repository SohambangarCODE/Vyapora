import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { BatchFormScreen } from './batch-form-screen';
import { OWNER, rpcByName } from './tuition-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  fakeTables(from, {
    staff: [
      { id: 's1', name: 'Anil Sir', active: true },
      { id: 's2', name: 'Old Teacher', active: false },
    ],
  });
});

describe('BatchFormScreen', () => {
  it('saves a batch with its teacher, days, time, seats and fee', async () => {
    rpcByName(rpc, { save_batch: 'b9' });
    await renderWithClient(<BatchFormScreen />);
    await fireEvent.changeText(screen.getByTestId('batch-name'), 'Maths 10');
    await fireEvent.press(await screen.findByTestId('batch-teacher-s1'));
    expect(screen.queryByTestId('batch-teacher-s2')).toBeNull();
    // Mon–Sat to start; drop Tue, Thu and Sat.
    for (const d of [2, 4, 6]) await fireEvent.press(screen.getByTestId(`batch-day-${d}`));
    await fireEvent.changeText(screen.getByTestId('batch-start'), '17:00');
    await fireEvent.changeText(screen.getByTestId('batch-end'), '18:30');
    await fireEvent.changeText(screen.getByTestId('batch-capacity'), '30');
    await fireEvent.changeText(screen.getByTestId('batch-fee'), '1500');
    await fireEvent.press(screen.getByTestId('batch-save'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/m/tuition/batches/b9'));
    expect(rpc).toHaveBeenCalledWith(
      'save_batch',
      expect.objectContaining({ p_name: 'Maths 10', p_teacher_staff_id: 's1', p_days: [1, 3, 5], p_start_time: '17:00', p_end_time: '18:30', p_capacity: 30, p_monthly_fee: 1500 }),
    );
  });

  it('asks for a name, a day and a sensible time', async () => {
    rpcByName(rpc, {});
    await renderWithClient(<BatchFormScreen />);
    for (const d of [1, 2, 3, 4, 5, 6]) await fireEvent.press(screen.getByTestId(`batch-day-${d}`));
    await fireEvent.changeText(screen.getByTestId('batch-start'), '18:00');
    await fireEvent.changeText(screen.getByTestId('batch-end'), '17:00');
    await fireEvent.press(screen.getByTestId('batch-save'));
    expect(await screen.findByText('Enter a batch name.')).toBeTruthy();
    expect(screen.getByText('Pick at least one day.')).toBeTruthy();
    expect(screen.getByText('Enter times like 17:30, ending after the start.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('save_batch', expect.anything());
  });
});
