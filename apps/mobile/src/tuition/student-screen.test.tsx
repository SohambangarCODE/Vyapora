import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { StudentScreen } from './student-screen';
import { DUE, ENROLLMENT, OWNER, STUDENT, daysAhead, rpcByName, today } from './tuition-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  rpcByName(rpc, {});
  fakeTables(from, {
    student_list: STUDENT(),
    enrollments: [ENROLLMENT()],
    fee_dues: [
      DUE({ id: 'd1', paid: 500 }),
      DUE({ id: 'd2', period: '2026-12-01', due_on: daysAhead(5), adjust_reason: 'Sibling discount', amount: 1200 }),
    ],
    fee_receipts: [{ id: 'r1', number: 'REC/2026-27/0001', paid_on: '2026-11-12', amount: 500, method: 'cash', status: 'active', student_id: 'st1', student_name: 'Riya Shah' }],
    student_attendance: [{ present: true }, { present: true }, { present: false }],
  });
});

describe('StudentScreen', () => {
  it('shows the parent, what is owed, fees by month, receipts and attendance', async () => {
    await renderWithClient(<StudentScreen studentId="st1" />);
    expect(await screen.findByTestId('student-balance')).toHaveTextContent('Owes ₹3,000.00');
    expect(screen.getByText('Parent: Meena Shah · 9876543210')).toBeTruthy();
    expect(screen.getByTestId('enrollment-e1')).toHaveTextContent(/Maths 10.*Mon, Wed, Fri.*₹1,500\.00 a month/);
    expect(screen.getByTestId('due-d1')).toHaveTextContent(/Nov 2026 · Maths 10 · ₹1,500\.00.*₹500\.00 paid/);
    expect(screen.getByTestId('due-d2')).toHaveTextContent(/Changed: Sibling discount/);
    expect(screen.getByTestId('student-attendance')).toHaveTextContent('Last 30 days: present in 2 of 3 classes');
    await fireEvent.press(screen.getByTestId('student-receipt-r1'));
    expect(router.push).toHaveBeenCalledWith('/m/tuition/receipts/r1');
    await fireEvent.press(screen.getByTestId('student-collect'));
    expect(router.push).toHaveBeenCalledWith('/m/tuition/students/st1/collect');
  });

  it('takes the student out of a batch from a chosen last day', async () => {
    await renderWithClient(<StudentScreen studentId="st1" />);
    await fireEvent.press(await screen.findByTestId('enrollment-leave-e1'));
    await fireEvent.press(screen.getByTestId('leave-confirm'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('end_enrollment', { p_enrollment_id: 'e1', p_on: today() }));
  });

  it('changes a fee only with a reason', async () => {
    await renderWithClient(<StudentScreen studentId="st1" />);
    await fireEvent.press(await screen.findByTestId('due-adjust-d1'));
    expect(screen.getByText("0 waives it. It can't go below what's already paid (₹500.00).")).toBeTruthy();
  });
});
