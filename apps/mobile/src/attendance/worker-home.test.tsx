import { fireEvent, screen } from '@testing-library/react-native';
import { toLocalDateString } from '@vyapora/shared';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { usePunchQueue, type QueuedPunch } from './punch-queue';
import { WorkerHome } from './worker-home';
import { fakeTables } from '@/test-utils/supabase-mock';
import { router } from 'expo-router';

jest.mock('@/auth/session-provider', () => ({
  useSession: () => ({ session: { user: { id: 'user-1' } }, loading: false }),
}));
jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-network', () => ({
  addNetworkStateListener: jest.fn(() => ({ remove: jest.fn() })),
}));
jest.mock('expo-file-system', () => ({
  File: jest.fn(() => ({ exists: false, delete: jest.fn() })),
}));
jest.mock('./sync-punches', () => ({
  syncPunches: jest.fn(async () => ({ synced: 0, failed: 0 })),
}));

const rpc = supabase.rpc as jest.Mock;
const today = toLocalDateString();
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
  status: 'pending',
  attempts: 0,
  lastError: null,
  userId: 'user-1',
  ...over,
});

beforeAll(() => initI18n('en'));
beforeEach(() => {
  usePunchQueue.setState({ punches: [] });
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role: 'staff',
    staffId: 'staff-1',
  });
  rpc.mockResolvedValue({ data: [], error: null });
});

describe('WorkerHome', () => {
  it('shows Clock out after an in today', async () => {
    rpc.mockResolvedValue({
      data: [
        {
          on_date: today,
          status: 'in',
          first_in: new Date().toISOString(),
          last_out: null,
          worked_minutes: 0,
          late_minutes: 0,
          flags: [],
        },
      ],
      error: null,
    });
    await renderWithClient(<WorkerHome />);
    expect(await screen.findByText(i18n.t('clock.clockOut'))).toBeTruthy();
    expect(screen.getByText('Glow Salon')).toBeTruthy();
  });

  it('shows how many punches are waiting', async () => {
    usePunchQueue.setState({
      punches: [
        queued({ deviceTime: new Date(Date.now() - 60_000).toISOString() }),
        queued({ clientUuid: 'p2', kind: 'out' }),
      ],
    });
    await renderWithClient(<WorkerHome />);
    expect(await screen.findByText(i18n.t('clock.waiting', { count: 2 }))).toBeTruthy();
    // The newest queued punch was an "out", so the next one is an "in".
    expect(screen.getByText(i18n.t('clock.clockIn'))).toBeTruthy();
  });

  it('shows why a punch failed', async () => {
    usePunchQueue.setState({
      punches: [queued({ status: 'failed', lastError: 'errors.notAStaffMember' })],
    });
    await renderWithClient(<WorkerHome />);
    expect(
      await screen.findByText(i18n.t('errors.notAStaffMember'), { exact: false }),
    ).toBeTruthy();
    expect(screen.getByTestId('dismiss-failed-p1')).toBeTruthy();
  });

  it("also shows a refused punch from a business they've been removed from", async () => {
    usePunchQueue.setState({
      punches: [
        queued({
          clientUuid: 'gone',
          businessId: 'old-shop',
          status: 'failed',
          lastError: 'errors.notAStaffMember',
        }),
      ],
    });
    await renderWithClient(<WorkerHome />);
    expect(await screen.findByTestId('dismiss-failed-gone')).toBeTruthy();
  });

  it('worker home shows My salary only when payroll is on', async () => {
    fakeTables(supabase.from as jest.Mock, { business_modules: [{ module_key: 'attendance' }] });
    const view = await renderWithClient(<WorkerHome />);
    await screen.findByTestId('clock-button');
    expect(screen.queryByTestId('my-salary')).toBeNull();
    view.unmount();

    fakeTables(supabase.from as jest.Mock, {
      business_modules: [
        { module_key: 'attendance' },
        { module_key: 'staff' },
        { module_key: 'payroll' },
      ],
    });
    await renderWithClient(<WorkerHome />);
    await fireEvent.press(await screen.findByTestId('my-salary'));
    expect(router.push).toHaveBeenCalledWith('/m/payroll/mine');
  });
});
