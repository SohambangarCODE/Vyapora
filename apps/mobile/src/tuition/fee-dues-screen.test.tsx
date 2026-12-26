import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Linking } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { FeeDuesScreen } from './fee-dues-screen';
import { OWNER, rpcByName } from './tuition-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const ROW = (over: Record<string, unknown> = {}) => ({
  student_id: 'st1',
  name: 'Riya Shah',
  class_label: '10th',
  guardian_name: 'Meena Shah',
  guardian_phone: '9876543210',
  balance: 3000,
  dues: 2,
  oldest_due_on: '2026-11-10',
  reminded_on: null,
  periods: ['2026-11-01', '2026-12-01'],
  ...over,
});

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

describe('FeeDuesScreen', () => {
  it('lists who owes what since when, with the total', async () => {
    rpcByName(rpc, { fee_dues_list: [ROW(), ROW({ student_id: 'st2', name: 'Om Joshi', balance: 1500, reminded_on: '2026-12-20', periods: ['2026-12-01'] })] });
    await renderWithClient(<FeeDuesScreen />);
    expect(await screen.findByTestId('dues-total')).toHaveTextContent('₹4,500.00 due from 2 students');
    expect(screen.getByTestId('dues-row-st1')).toHaveTextContent(/Riya Shah · ₹3,000\.00.*10th · Nov 2026, Dec 2026.*Due since/);
    expect(screen.getByTestId('dues-row-st2')).toHaveTextContent(/Reminded/);
    await fireEvent.press(screen.getByTestId('dues-collect-st2'));
    expect(router.push).toHaveBeenCalledWith('/m/tuition/students/st2/collect');
  });

  it('sends a polite WhatsApp reminder naming the months, and records it', async () => {
    rpcByName(rpc, { fee_dues_list: [ROW()] });
    await renderWithClient(<FeeDuesScreen />);
    await fireEvent.press(await screen.findByTestId('dues-remind-st1'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('mark_fee_reminded', { p_student_id: 'st1' }));
    const url = decodeURIComponent((Linking.openURL as jest.Mock).mock.calls[0][0]);
    expect(url).toContain('919876543210');
    expect(url).toContain("Namaste Meena Shah, a gentle reminder from Bright Classes: Riya Shah's fees of ₹3,000.00 are due (Nov 2026, Dec 2026)");
  });

  it('says when no phone is saved, and records nothing', async () => {
    rpcByName(rpc, { fee_dues_list: [ROW({ guardian_phone: null })] });
    await renderWithClient(<FeeDuesScreen />);
    await fireEvent.press(await screen.findByTestId('dues-remind-st1'));
    expect(await screen.findByText("No parent's phone saved for Riya Shah.")).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('mark_fee_reminded', expect.anything());
  });
});
