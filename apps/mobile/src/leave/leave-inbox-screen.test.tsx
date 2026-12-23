import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { LeaveInboxScreen } from './leave-inbox-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const REQUESTS = [
  { id: 'r1', staff_id: 's1', from_date: '2027-01-05', to_date: '2027-01-06', status: 'pending', reason: 'Trip', decision_note: null, staff: { name: 'Asha' }, leave_type: { name: 'Casual' } },
  { id: 'r9', staff_id: 'me', from_date: '2027-01-07', to_date: '2027-01-07', status: 'pending', reason: null, decision_note: null, staff: { name: 'Manager Me' }, leave_type: { name: 'Casual' } },
  { id: 'r2', staff_id: 's2', from_date: '2026-11-10', to_date: '2026-11-10', status: 'approved', reason: null, decision_note: null, staff: { name: 'Ravi' }, leave_type: { name: 'Sick' } },
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  rpc.mockReset();
  rpc.mockResolvedValue({ data: null, error: null });
  fakeTables(supabase.from as jest.Mock, { leave_requests: REQUESTS });
  (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'manager', staffId: 'me' });
});

describe('LeaveInboxScreen', () => {
  it('approves a request', async () => {
    await renderWithClient(<LeaveInboxScreen />);
    await fireEvent.press(await screen.findByTestId('approve-r1'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('decide_leave', { p_request_id: 'r1', p_approve: true }));
    // Nobody decides their own leave.
    expect(screen.queryByTestId('approve-r9')).toBeNull();
  });

  it('rejecting asks for a note', async () => {
    await renderWithClient(<LeaveInboxScreen />);
    await fireEvent.press(await screen.findByTestId('reject-r1'));
    expect(screen.getByTestId('note-save')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('note-input'), 'Short-staffed that week');
    await fireEvent.press(screen.getByTestId('note-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('decide_leave', { p_request_id: 'r1', p_approve: false, p_note: 'Short-staffed that week' }),
    );
  });
});
