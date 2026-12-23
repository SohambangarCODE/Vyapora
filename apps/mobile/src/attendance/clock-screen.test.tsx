import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { ClockScreen } from './clock-screen';
import { getPosition } from './get-position';
import { usePunchQueue } from './punch-queue';
import { saveSelfie } from './save-selfie';

jest.mock('@/auth/session-provider', () => ({ useSession: () => ({ session: { user: { id: 'user-1' } }, loading: false }) }));
jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { back: jest.fn(), replace: jest.fn() } }));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));
jest.mock('expo-network', () => ({
  getNetworkStateAsync: jest.fn(async () => ({ isConnected: false, isInternetReachable: false })),
}));
jest.mock('./get-position', () => ({ getPosition: jest.fn() }));
jest.mock('./save-selfie', () => ({
  saveSelfie: jest.fn(async () => 'file:///doc/punches/uuid-1.jpg'),
}));
jest.mock('./use-punch-sync', () => ({
  usePunchSync: () => ({ syncNow: jest.fn(async () => undefined), pendingCount: 0, failed: [] }),
}));
// The camera can't run under Jest: a stand-in "shutter" that hands back a photo.
jest.mock('./selfie-camera', () => ({
  SelfieCamera: ({ onCapture }: { onCapture: (uri: string) => void }) => {
    const { Pressable: P, Text: T } = jest.requireActual('react-native');
    return (
      <P testID="shutter" onPress={() => onCapture('file:///cache/photo.jpg')}>
        <T>shutter</T>
      </P>
    );
  },
}));

const position = getPosition as jest.Mock;
const SHOP = {
  id: 'biz-1',
  name: 'Glow Salon',
  lat: 18.5204,
  lng: 73.8567,
  geofence_radius_m: 150,
  timezone: 'Asia/Kolkata',
};

beforeAll(() => initI18n('en'));
beforeEach(() => {
  localStorage.clear();
  usePunchQueue.setState({ punches: [] });
  fakeTables(supabase.from as jest.Mock, { businesses: SHOP });
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role: 'staff',
    staffId: 'staff-1',
  });
});

describe('ClockScreen', () => {
  it('outside the fence shows the distance warning but still allows clocking in', async () => {
    position.mockResolvedValue({
      ok: true,
      lat: 18.5204,
      lng: 73.8583,
      accuracyM: 15,
      mocked: false,
    });
    await renderWithClient(<ClockScreen kind="in" />);
    expect(
      await screen.findByText(i18n.t('clock.warning.outside_geofence', { distance: 169 })),
    ).toBeTruthy();
    expect(screen.getByTestId('take-selfie')).toBeTruthy();
  });

  it('denied location offers to continue without it', async () => {
    position.mockResolvedValue({ ok: false, reason: 'denied' });
    await renderWithClient(<ClockScreen kind="in" />);
    expect(await screen.findByText(i18n.t('clock.locationDenied'))).toBeTruthy();
    expect(screen.getByTestId('open-settings')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('continue-without-location'));
    expect(await screen.findByTestId('take-selfie')).toBeTruthy();
  });

  it('taking the selfie queues a punch with position, offline flag and file path', async () => {
    position.mockResolvedValue({
      ok: true,
      lat: 18.5205,
      lng: 73.8568,
      accuracyM: 12,
      mocked: false,
    });
    await renderWithClient(<ClockScreen kind="in" />);
    await fireEvent.press(await screen.findByTestId('take-selfie'));
    await fireEvent.press(await screen.findByTestId('shutter'));
    await waitFor(() => expect(usePunchQueue.getState().punches).toHaveLength(1));
    expect(saveSelfie).toHaveBeenCalledWith('file:///cache/photo.jpg', 'uuid-1');
    expect(usePunchQueue.getState().punches[0]).toEqual(
      expect.objectContaining({
        clientUuid: 'uuid-1',
        userId: 'user-1',
        businessId: 'biz-1',
        staffId: 'staff-1',
        kind: 'in',
        lat: 18.5205,
        lng: 73.8568,
        accuracyM: 12,
        mocked: false,
        offline: true,
        selfieUri: 'file:///doc/punches/uuid-1.jpg',
        status: 'pending',
        attempts: 0,
      }),
    );
    expect(await screen.findByTestId('punch-done')).toBeTruthy();
  });
});
