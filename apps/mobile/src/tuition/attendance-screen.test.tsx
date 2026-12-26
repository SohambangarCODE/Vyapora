import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { AttendanceScreen } from './attendance-screen';
import { OWNER, ROSTER, TEACHER, daysAgo, rpcByName, today } from './tuition-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const ROSTER_ROWS = [
  ROSTER(),
  ROSTER({ student_id: 'st2', name: 'Kabir Rao', guardian_name: null, guardian_phone: '9123456780' }),
  ROSTER({ student_id: 'st3', name: 'Om Joshi', guardian_phone: null }),
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

describe('AttendanceScreen', () => {
  it('starts everyone present; saves the tapped absentees, then offers a WhatsApp alert per parent', async () => {
    rpcByName(rpc, { batch_roster: ROSTER_ROWS });
    await renderWithClient(<AttendanceScreen batchId="b1" batchName="Maths 10" />);
    expect(await screen.findByTestId('attendance-student-st1')).toHaveTextContent(/Riya Shah.*Present/);
    expect(screen.getByText('Everyone is present. Tap the students who are absent.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('attendance-student-st2'));
    await fireEvent.press(screen.getByTestId('attendance-student-st3'));
    expect(screen.getByTestId('attendance-student-st2')).toHaveTextContent(/Absent/);
    await fireEvent.press(screen.getByTestId('attendance-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('mark_batch_attendance', { p_batch_id: 'b1', p_date: today(), p_absent_ids: ['st2', 'st3'] }),
    );
    expect(await screen.findByText('Saved. Absent: 2.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('attendance-alert-st2'));
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalledTimes(1));
    const url = decodeURIComponent((Linking.openURL as jest.Mock).mock.calls[0][0]);
    expect(url).toContain('919123456780');
    expect(url).toContain('Namaste Parent, Kabir Rao was absent from Maths 10 at Bright Classes');
    expect(screen.getByTestId('attendance-alert-st2')).toHaveTextContent("Sent to Kabir Rao's parent");
    // No phone saved: says so instead of opening WhatsApp.
    await fireEvent.press(screen.getByTestId('attendance-alert-st3'));
    expect(await screen.findByText("No parent's phone saved for Om Joshi.")).toBeTruthy();
  });

  it("shows a day's saved marks so they can be changed", async () => {
    rpcByName(rpc, { batch_roster: [ROSTER({ present: true }), ROSTER({ student_id: 'st2', name: 'Kabir Rao', present: false })] });
    await renderWithClient(<AttendanceScreen batchId="b1" />);
    expect(await screen.findByTestId('attendance-student-st2')).toHaveTextContent(/Absent/);
    expect(screen.getByText('Already marked. Tap to change, then save.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('attendance-student-st2'));
    await fireEvent.press(screen.getByTestId('attendance-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('mark_batch_attendance', expect.objectContaining({ p_absent_ids: [] })),
    );
  });

  it('lets a teacher pick only today or yesterday', async () => {
    (useActiveBusiness as jest.Mock).mockReturnValue(TEACHER);
    rpcByName(rpc, { batch_roster: ROSTER_ROWS });
    await renderWithClient(<AttendanceScreen batchId="b1" />);
    await screen.findByTestId('attendance-student-st1');
    expect(screen.queryByTestId('attendance-date')).toBeNull();
    await fireEvent.press(screen.getByTestId(`attendance-day-${daysAgo(1)}`));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('batch_roster', { p_batch_id: 'b1', p_date: daysAgo(1) }));
  });
});
