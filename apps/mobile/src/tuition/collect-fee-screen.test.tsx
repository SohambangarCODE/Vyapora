import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { CollectFeeScreen } from './collect-fee-screen';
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
  fakeTables(from, {
    student_list: STUDENT(),
    enrollments: [ENROLLMENT()],
    fee_dues: [
      DUE({ id: 'd1', paid: 500 }),
      DUE({ id: 'd2', period: '2026-12-01', due_on: today() }),
      DUE({ id: 'd3', period: '2027-01-01', due_on: daysAhead(20) }),
      DUE({ id: 'paid', period: '2026-10-01', paid: 1500 }),
    ],
    fee_receipts: [],
    student_attendance: [],
  });
});

describe('CollectFeeScreen', () => {
  it('ticks the fees already due and fills in what is left of them', async () => {
    rpcByName(rpc, {});
    await renderWithClient(<CollectFeeScreen studentId="st1" />);
    expect(await screen.findByTestId('collect-selected')).toHaveTextContent('Ticked: ₹2,500.00');
    expect(screen.getByTestId('collect-amount').props.value).toBe('2500');
    expect(screen.queryByTestId('collect-due-paid')).toBeNull();
    expect(screen.getByTestId('collect-due-d3').props.accessibilityState).toEqual({ checked: false });
    // Paying ahead: tick next month too.
    await fireEvent.press(screen.getByTestId('collect-due-d3'));
    expect(screen.getByTestId('collect-amount').props.value).toBe('4000');
  });

  it('saves the payment against the ticked fees and opens the receipt', async () => {
    rpcByName(rpc, { collect_fee: 'rec-9' });
    await renderWithClient(<CollectFeeScreen studentId="st1" />);
    await screen.findByTestId('collect-selected');
    await fireEvent.press(screen.getByTestId('collect-due-d2'));
    await fireEvent.press(screen.getByTestId('collect-method-upi'));
    await fireEvent.press(screen.getByTestId('collect-save'));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/m/tuition/receipts/rec-9'));
    expect(rpc).toHaveBeenCalledWith(
      'collect_fee',
      expect.objectContaining({ p_business_id: 'biz-1', p_student_id: 'st1', p_amount: 1000, p_method: 'upi', p_due_ids: ['d1'] }),
    );
  });

  it('refuses more than the ticked fees, and nothing ticked', async () => {
    rpcByName(rpc, {});
    await renderWithClient(<CollectFeeScreen studentId="st1" />);
    await screen.findByTestId('collect-selected');
    await fireEvent.changeText(screen.getByTestId('collect-amount'), '9000');
    await fireEvent.press(screen.getByTestId('collect-save'));
    expect(await screen.findByText("That's more than the ₹2,500.00 ticked.")).toBeTruthy();
    await fireEvent.press(screen.getByTestId('collect-due-d1'));
    await fireEvent.press(screen.getByTestId('collect-due-d2'));
    await fireEvent.press(screen.getByTestId('collect-save'));
    expect(await screen.findByText('Tick at least one fee.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('collect_fee', expect.anything());
  });
});
