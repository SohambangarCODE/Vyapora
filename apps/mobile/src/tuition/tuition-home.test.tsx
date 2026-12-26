import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { TuitionHome } from './tuition-home';
import { DAY_BATCH, OWNER, TEACHER, rpcByName } from './tuition-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const TODAY = { date: '2026-12-26', holiday: null, batches: [DAY_BATCH()], unmarked: 1, due_total: 3000, due_students: 2, collected_month: 9000, students: 30 };

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
});

describe('TuitionHome', () => {
  it("gives the owner the day's batches, fee totals and every tuition tool", async () => {
    fakeTables(from, { tuition_settings: null });
    rpcByName(rpc, { tuition_today: TODAY });
    await renderWithClient(<TuitionHome />);
    expect(await screen.findByTestId('tuition-hub-fees')).toHaveTextContent('Fees due ₹3,000.00 from 2 students · Collected this month ₹9,000.00');
    expect(screen.getByTestId('day-batch-b1')).toHaveTextContent(/Teacher: Anil Sir/);
    await fireEvent.press(screen.getByTestId('tuition-dues'));
    expect(router.push).toHaveBeenCalledWith('/m/tuition/dues');
  });

  it('shows the fee due day in use (10th if never set) and saves a new one', async () => {
    fakeTables(from, { tuition_settings: null });
    rpcByName(rpc, { tuition_today: TODAY });
    await renderWithClient(<TuitionHome />);
    await waitFor(() => expect(screen.getByTestId('tuition-due-day').props.value).toBe('10'));
    await fireEvent.changeText(screen.getByTestId('tuition-due-day'), '5');
    await fireEvent.press(screen.getByTestId('tuition-due-day-save'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('save_tuition_settings', { p_business_id: 'biz-1', p_fee_due_day: 5 }));
    expect(await screen.findByText('Saved.')).toBeTruthy();
  });

  it('shows a saved fee due day', async () => {
    fakeTables(from, { tuition_settings: { fee_due_day: 7 } });
    rpcByName(rpc, { tuition_today: TODAY });
    await renderWithClient(<TuitionHome />);
    await waitFor(() => expect(screen.getByTestId('tuition-due-day').props.value).toBe('7'));
  });

  it('says "1 student", not "1 students"', async () => {
    fakeTables(from, { tuition_settings: null });
    rpcByName(rpc, { tuition_today: { ...TODAY, due_students: 1 } });
    await renderWithClient(<TuitionHome />);
    expect(await screen.findByTestId('tuition-hub-fees')).toHaveTextContent(/^Fees due ₹3,000\.00 from 1 student · Collected/);
  });

  it('gives a teacher only their batches today', async () => {
    (useActiveBusiness as jest.Mock).mockReturnValue(TEACHER);
    rpcByName(rpc, { my_batches: [] });
    await renderWithClient(<TuitionHome />);
    expect(await screen.findByText('No batches today.')).toBeTruthy();
    expect(screen.queryByTestId('tuition-dues')).toBeNull();
    expect(rpc).not.toHaveBeenCalledWith('tuition_today', expect.anything());
  });
});
