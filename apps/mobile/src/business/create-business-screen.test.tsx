import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Location from 'expo-location';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { CreateBusinessScreen } from './create-business-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(),
  getCurrentPositionAsync: jest.fn(),
  Accuracy: { High: 4 },
}));

const rpc = supabase.rpc as jest.Mock;
const requestPermission = Location.requestForegroundPermissionsAsync as jest.Mock;
const getPosition = Location.getCurrentPositionAsync as jest.Mock;

const renderScreen = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: Infinity }, mutations: { retry: 0, gcTime: Infinity } } })}>
      <CreateBusinessScreen />
    </QueryClientProvider>,
  );

const fillNameAndType = async () => {
  await fireEvent.changeText(screen.getByTestId('business-name-input'), 'Glow Salon');
  await fireEvent.press(screen.getByTestId('type-salon'));
};

beforeAll(() => initI18n('en'));
beforeEach(() => {
  rpc.mockReset();
  requestPermission.mockReset();
  getPosition.mockReset();
});

describe('CreateBusinessScreen', () => {
  it('creates exactly one business when submit is pressed twice', async () => {
    let resolve: (v: unknown) => void = () => {};
    rpc.mockReturnValue(new Promise((r) => (resolve = r)));
    await renderScreen();
    await fillNameAndType();
    await fireEvent.press(screen.getByTestId('create-business-button'));
    await fireEvent.press(screen.getByTestId('create-business-button'));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    resolve({ data: 'b1', error: null });
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    expect(rpc).toHaveBeenCalledWith('create_business', expect.objectContaining({ p_name: 'Glow Salon', p_type: 'salon' }));
  });

  it('still creates the business when location permission is denied', async () => {
    requestPermission.mockResolvedValue({ status: 'denied' });
    rpc.mockResolvedValue({ data: 'b1', error: null });
    await renderScreen();
    await fillNameAndType();
    await fireEvent.press(screen.getByTestId('use-location-button'));
    await waitFor(() => expect(screen.getByText(i18n.t('onboarding.locationSkipped'))).toBeTruthy());
    await fireEvent.press(screen.getByTestId('create-business-button'));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    const args = rpc.mock.calls[0]![1];
    expect(args.p_lat).toBeUndefined();
    expect(args.p_lng).toBeUndefined();
    expect(getPosition).not.toHaveBeenCalled();
  });

  it('sends the current location rounded to 6 decimals when granted', async () => {
    requestPermission.mockResolvedValue({ status: 'granted' });
    getPosition.mockResolvedValue({ coords: { latitude: 18.5204303, longitude: 73.8567437 } });
    rpc.mockResolvedValue({ data: 'b1', error: null });
    await renderScreen();
    await fillNameAndType();
    await fireEvent.press(screen.getByTestId('use-location-button'));
    await waitFor(() => expect(screen.getByText(i18n.t('onboarding.locationSet'))).toBeTruthy());
    await fireEvent.press(screen.getByTestId('create-business-button'));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(1));
    expect(rpc.mock.calls[0]![1]).toEqual(
      expect.objectContaining({ p_lat: 18.52043, p_lng: 73.856744, p_geofence_radius_m: 150 }),
    );
  });

  it('retries after a network error with the same request id, so a lost response cannot create a duplicate', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'TypeError: Network request failed' } });
    rpc.mockResolvedValueOnce({ data: 'b1', error: null });
    await renderScreen();
    await fillNameAndType();
    await fireEvent.press(screen.getByTestId('create-business-button'));
    await waitFor(() => expect(screen.getByText(i18n.t('errors.network'))).toBeTruthy());
    await fireEvent.press(screen.getByTestId('create-business-button'));
    await waitFor(() => expect(rpc).toHaveBeenCalledTimes(2));
    const [first, second] = rpc.mock.calls.map((c) => c[1].p_request_id);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
  });

  it('shows a friendly message at the plan limit', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'PLAN_LIMIT_BUSINESSES' } });
    await renderScreen();
    await fillNameAndType();
    await fireEvent.press(screen.getByTestId('create-business-button'));
    await waitFor(() => expect(screen.getByText(i18n.t('errors.planLimitBusinesses'))).toBeTruthy());
  });

  it('does not submit without a valid name', async () => {
    await renderScreen();
    await fireEvent.changeText(screen.getByTestId('business-name-input'), 'A');
    await fireEvent.press(screen.getByTestId('create-business-button'));
    await waitFor(() => expect(screen.getByText(i18n.t('onboarding.nameInvalid'))).toBeTruthy());
    expect(rpc).not.toHaveBeenCalled();
  });
});
