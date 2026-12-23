import { fireEvent, render, screen } from '@testing-library/react-native';
import { i18n, initI18n } from '@/i18n';
import { usePunchQueue, type QueuedPunch } from './punch-queue';
import { FailedPunches } from './failed-punches';

jest.mock('@/auth/session-provider', () => ({
  useSession: () => ({ session: { user: { id: 'user-1' } }, loading: false }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: {} }));
jest.mock('expo-file-system', () => ({
  File: jest.fn(() => ({ exists: false, delete: jest.fn() })),
}));

const queued = (over: Partial<QueuedPunch>): QueuedPunch => ({
  clientUuid: 'p1',
  businessId: 'biz-1',
  staffId: 'staff-1',
  kind: 'in',
  deviceTime: new Date().toISOString(),
  lat: null,
  lng: null,
  accuracyM: null,
  mocked: false,
  offline: true,
  selfieUri: null,
  selfieUploaded: false,
  status: 'failed',
  attempts: 1,
  lastError: 'errors.notAStaffMember',
  userId: 'user-1',
  ...over,
});

beforeAll(() => initI18n('en'));

describe('FailedPunches', () => {
  it("lists the signed-in person's refused punches from every business, and only theirs", async () => {
    usePunchQueue.setState({
      punches: [
        queued({ clientUuid: 'a' }),
        queued({ clientUuid: 'b', businessId: 'old-shop' }),
        queued({ clientUuid: 'c', status: 'pending', lastError: null }),
        queued({ clientUuid: 'd', userId: 'user-2' }),
      ],
    });
    await render(<FailedPunches />);
    expect(screen.getByTestId('dismiss-failed-a')).toBeTruthy();
    expect(screen.getByTestId('dismiss-failed-b')).toBeTruthy();
    expect(screen.queryByTestId('dismiss-failed-c')).toBeNull();
    expect(screen.queryByTestId('dismiss-failed-d')).toBeNull();
    expect(screen.getAllByText(i18n.t('errors.notAStaffMember'), { exact: false })).toHaveLength(2);
  });

  it('OK removes a refused punch from the phone', async () => {
    usePunchQueue.setState({ punches: [queued({ clientUuid: 'a' })] });
    await render(<FailedPunches />);
    await fireEvent.press(screen.getByTestId('dismiss-failed-a'));
    expect(usePunchQueue.getState().punches).toEqual([]);
    expect(screen.queryByTestId('dismiss-failed-a')).toBeNull();
  });
});
