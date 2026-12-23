import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { getPosition } from './get-position';
import { ShopLocationScreen } from './shop-location-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('./get-position', () => ({ getPosition: jest.fn() }));

beforeAll(() => initI18n('en'));

describe('ShopLocationScreen', () => {
  it('saves the current position and radius', async () => {
    (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'owner', staffId: null });
    const q = fakeQuery({ name: 'Glow Salon', lat: null, lng: null, geofence_radius_m: 150, timezone: 'Asia/Kolkata' });
    (supabase.from as jest.Mock).mockReturnValue(q);
    (getPosition as jest.Mock).mockResolvedValue({ ok: true, lat: 18.52041, lng: 73.85671, accuracyM: 8, mocked: false });

    await renderWithClient(<ShopLocationScreen />);
    await screen.findByText('150 m');
    await fireEvent.press(screen.getByTestId('use-current-location'));
    await fireEvent.press(await screen.findByTestId('radius-plus'));
    expect(screen.getByText('200 m')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('save-location'));
    await waitFor(() => expect(q.update).toHaveBeenCalledWith({ lat: 18.52041, lng: 73.85671, geofence_radius_m: 200 }));
    expect(q.eq).toHaveBeenCalledWith('id', 'biz-1');
  });
});
