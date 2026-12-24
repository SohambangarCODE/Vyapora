import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { StaffDayScreen } from './staff-day-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn(), storage: { from: jest.fn() } } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));

const rpc = supabase.rpc as jest.Mock;
const createSignedUrls = jest.fn();
const PUNCHES = [
  { id: 'e1', kind: 'in', punched_at: '2026-12-22T03:40:00Z', status: 'flagged', flags: ['outside_geofence'], selfie_path: 'biz-1/s1/e1.jpg', source: 'self', note: null },
  { id: 'e2', kind: 'out', punched_at: '2026-12-22T12:40:00Z', status: 'ok', flags: [], selfie_path: null, source: 'self', note: null },
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  rpc.mockReset();
  rpc.mockImplementation(async (fn: string) =>
    fn === 'attendance_board'
      ? { data: [{ staff_id: 's1', name: 'Asha', designation: null, status: 'present', first_in: PUNCHES[0]!.punched_at, last_out: PUNCHES[1]!.punched_at, worked_minutes: 480, late_minutes: 0, flagged_count: 1, overridden: false }], error: null }
      : { data: null, error: null },
  );
  (supabase.from as jest.Mock).mockImplementation(() => fakeQuery(PUNCHES));
  createSignedUrls.mockResolvedValue({ data: [{ path: 'biz-1/s1/e1.jpg', signedUrl: 'https://signed/e1', error: null }], error: null });
  (supabase.storage.from as jest.Mock).mockReturnValue({ createSignedUrls });
  (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'manager', staffId: null });
});

describe('StaffDayScreen', () => {
  it('requests signed URLs for selfies', async () => {
    await renderWithClient(<StaffDayScreen staffId="s1" date="2026-12-22" />);
    await waitFor(() => expect(createSignedUrls).toHaveBeenCalledWith(['biz-1/s1/e1.jpg'], 3600));
    expect(supabase.storage.from).toHaveBeenCalledWith('selfies');
    expect(await screen.findByTestId('selfie-e1')).toBeTruthy();
    expect(screen.getByText(i18n.t('punchFlags.outside_geofence'))).toBeTruthy();
  });

  it("a punch whose selfie was deleted says so instead of showing a photo", async () => {
    (supabase.from as jest.Mock).mockImplementation(() =>
      fakeQuery([
        { ...PUNCHES[1]!, id: 'e3', kind: 'in', selfie_path: null, selfie_deleted_at: '2026-12-20T21:00:00Z' },
      ]),
    );
    await renderWithClient(<StaffDayScreen staffId="s1" date="2026-12-22" />);
    expect(await screen.findByTestId('selfie-deleted-e3')).toHaveTextContent(i18n.t('attendance.selfieDeleted'));
    expect(screen.queryByTestId('selfie-e3')).toBeNull();
  });

  it('approve calls review_punch', async () => {
    await renderWithClient(<StaffDayScreen staffId="s1" date="2026-12-22" />);
    await fireEvent.press(await screen.findByTestId('approve-e1'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('review_punch', { p_event_id: 'e1', p_approve: true }));
  });

  it('reject needs a note before it can be saved', async () => {
    await renderWithClient(<StaffDayScreen staffId="s1" date="2026-12-22" />);
    await fireEvent.press(await screen.findByTestId('reject-e1'));
    expect(screen.getByTestId('note-save')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('note-input'), '   ');
    expect(screen.getByTestId('note-save')).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId('note-input'), 'Was at home');
    expect(screen.getByTestId('note-save')).not.toBeDisabled();
    await fireEvent.press(screen.getByTestId('note-save'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('review_punch', { p_event_id: 'e1', p_approve: false, p_note: 'Was at home' }));
  });
});
