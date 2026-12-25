import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { VehiclesScreen } from './vehicles-screen';
import { OWNER, VEHICLE } from './workshop-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const from = supabase.from as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
});

describe('VehiclesScreen', () => {
  it('lists vehicles with owner and last reading; opens one; adds a new one', async () => {
    from.mockReturnValue(
      fakeQuery([
        VEHICLE(),
        VEHICLE({ id: 'v2', reg_no: 'KA01MJ9999', make: null, model: null, last_km: null }),
      ]),
    );
    await renderWithClient(<VehiclesScreen />);
    expect(await screen.findByTestId('vehicle-row-v1')).toHaveTextContent(
      /MH12AB1234.*Maruti Swift.*Asha Patil.*45,000 km/,
    );
    expect(from).toHaveBeenCalledWith('vehicles');
    await fireEvent.press(screen.getByTestId('vehicle-row-v2'));
    expect(router.push).toHaveBeenCalledWith('/m/workshop/vehicles/v2');
    await fireEvent.press(screen.getByTestId('vehicles-add'));
    expect(router.push).toHaveBeenCalledWith('/m/workshop/vehicles/new');
  });

  it('searches by registration number without spaces, and shows archived ones', async () => {
    const q = fakeQuery([]);
    from.mockReturnValue(q);
    await renderWithClient(<VehiclesScreen />);
    expect(await screen.findByText('No vehicles yet.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('vehicles-search'), 'mh 12-ab');
    await waitFor(() =>
      expect(q.or).toHaveBeenCalledWith(
        'reg_no.ilike.%MH12AB%,make.ilike.%mh 12-ab%,model.ilike.%mh 12-ab%',
      ),
    );
    expect(await screen.findByText('No vehicles match.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('vehicles-filter-archived'));
    await waitFor(() => expect(q.eq).toHaveBeenCalledWith('active', false));
  });
});
