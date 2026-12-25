import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { CUSTOMER } from '@/billing/billing-test-data';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { VehicleFormScreen } from './vehicle-form-screen';
import { OWNER, VEHICLE } from './workshop-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  fakeTables(from, { customer_dues: [CUSTOMER()], vehicles: VEHICLE() });
  rpc.mockResolvedValue({ data: 'v-new', error: null });
});

describe('VehicleFormScreen', () => {
  it('needs a customer and a valid number, saves it normalised, then opens the vehicle', async () => {
    await renderWithClient(<VehicleFormScreen />);
    await fireEvent.changeText(screen.getByTestId('vehicle-reg'), 'mh 1');
    await fireEvent.press(screen.getByTestId('vehicle-save'));
    expect(await screen.findByText('Enter 4 to 12 letters and digits.')).toBeTruthy();
    expect(screen.getByText('Choose the customer.')).toBeTruthy();
    expect(screen.queryByTestId('pick-walk-in')).toBeNull();
    expect(rpc).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByTestId('invoice-customer'));
    await fireEvent.press(await screen.findByTestId('pick-customer-c1'));
    await fireEvent.changeText(screen.getByTestId('vehicle-reg'), 'mh 12-ab 1234');
    await fireEvent.changeText(screen.getByTestId('vehicle-make'), 'Maruti');
    await fireEvent.changeText(screen.getByTestId('vehicle-model'), 'Swift');
    await fireEvent.press(screen.getByTestId('vehicle-fuel-diesel'));
    await fireEvent.changeText(screen.getByTestId('vehicle-year'), '2019');
    await fireEvent.press(screen.getByTestId('vehicle-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_vehicle', {
        p_business_id: 'biz-1',
        p_vehicle_id: null,
        p_customer_id: 'c1',
        p_reg_no: 'MH12AB1234',
        p_make: 'Maruti',
        p_model: 'Swift',
        p_fuel: 'diesel',
        p_year: 2019,
        p_note: null,
      }),
    );
    expect(router.replace).toHaveBeenCalledWith('/m/workshop/vehicles/v-new');
  });

  it('shows a duplicate number on the number field', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'REG_NO_TAKEN' } });
    await renderWithClient(<VehicleFormScreen />);
    await fireEvent.press(screen.getByTestId('invoice-customer'));
    await fireEvent.press(await screen.findByTestId('pick-customer-c1'));
    await fireEvent.changeText(screen.getByTestId('vehicle-reg'), 'MH12AB1234');
    await fireEvent.press(screen.getByTestId('vehicle-save'));
    expect(await screen.findByText('A vehicle with this number is already added.')).toBeTruthy();
  });

  it('edits an existing vehicle', async () => {
    await renderWithClient(<VehicleFormScreen vehicleId="v1" />);
    expect(await screen.findByDisplayValue('MH12AB1234')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('vehicle-model'), 'Dzire');
    await fireEvent.press(screen.getByTestId('vehicle-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'save_vehicle',
        expect.objectContaining({ p_vehicle_id: 'v1', p_customer_id: 'c1', p_model: 'Dzire' }),
      ),
    );
    expect(router.back).toHaveBeenCalled();
  });
});
