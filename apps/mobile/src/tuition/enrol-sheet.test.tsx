import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { EnrolSheet } from './enrol-sheet';
import { rpcByName, today } from './tuition-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const BATCH = (over: Record<string, unknown> = {}) => ({
  id: 'b1', name: 'Maths 10', subject: null, teacher_staff_id: null, teacher_name: null, days: [1, 3, 5],
  start_time: '17:00:00', end_time: '18:00:00', capacity: null, monthly_fee: 1500, active: true, enrolled: 4, ...over,
});

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  fakeTables(from, { batch_list: [BATCH(), BATCH({ id: 'b2', name: 'Science 10', monthly_fee: 1200 })] });
});

describe('EnrolSheet', () => {
  it("offers only batches the student isn't in, with the batch's usual fee filled in", async () => {
    rpcByName(rpc, { enroll_student: 'e9' });
    const onDone = jest.fn();
    await renderWithClient(<EnrolSheet businessId="biz-1" studentId="st1" exclude={['b1']} onDone={onDone} />);
    await fireEvent.press(await screen.findByTestId('enrol-batch-b2'));
    expect(screen.queryByTestId('enrol-batch-b1')).toBeNull();
    expect(screen.getByTestId('enrol-amount').props.value).toBe('1200');
    await fireEvent.press(screen.getByTestId('enrol-save'));
    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(rpc).toHaveBeenCalledWith('enroll_student', {
      p_student_id: 'st1', p_batch_id: 'b2', p_starts_on: today(), p_fee_plan: 'monthly', p_fee_amount: 1200, p_instalments: null,
    });
  });

  it('splits a course fee into parts, the last taking the leftover paise', async () => {
    rpcByName(rpc, { enroll_student: 'e9' });
    await renderWithClient(<EnrolSheet businessId="biz-1" studentId="st1" exclude={[]} onDone={jest.fn()} />);
    await fireEvent.press(await screen.findByTestId('enrol-batch-b1'));
    await fireEvent.press(screen.getByTestId('enrol-plan-course'));
    // The batch's monthly fee is not a course fee: the box empties so it isn't saved by mistake.
    expect(screen.getByTestId('enrol-amount').props.value).toBe('');
    await fireEvent.changeText(screen.getByTestId('enrol-amount'), '10000');
    await fireEvent.changeText(screen.getByTestId('enrol-instalments'), '3');
    expect(screen.getByTestId('enrol-preview')).toHaveTextContent('2 parts of ₹3,333.33, last part ₹3,333.34');
    await fireEvent.press(screen.getByTestId('enrol-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('enroll_student', expect.objectContaining({ p_fee_plan: 'course', p_fee_amount: 10000, p_instalments: 3 })),
    );
  });

  it('asks for a batch first, and shows a full batch from the server', async () => {
    rpcByName(rpc, { enroll_student: Object.assign(new Error('BATCH_FULL'), { message: 'BATCH_FULL' }) });
    await renderWithClient(<EnrolSheet businessId="biz-1" studentId="st1" exclude={[]} onDone={jest.fn()} />);
    await fireEvent.press(await screen.findByTestId('enrol-save'));
    expect(screen.getByText('Choose a batch.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('enrol-batch-b1'));
    await fireEvent.press(screen.getByTestId('enrol-save'));
    expect(await screen.findByText('This batch is full.')).toBeTruthy();
  });
});
