import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { VehicleScreen } from './vehicle-screen';
import { JOB, OWNER, VEHICLE } from './workshop-test-data';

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
  rpc.mockResolvedValue({ data: null, error: null });
});

describe('VehicleScreen', () => {
  it('shows the car, its owner, next service and its job history with re-work marked', async () => {
    fakeTables(from, {
      vehicles: VEHICLE({ next_service_on: '2027-06-25', next_service_km: 55000 }),
      job_board: [
        JOB({
          id: 'j2',
          number: 'JC-0002',
          status: 'open',
          rework_number: 'JC-0001',
          complaint: 'Noise again',
        }),
        JOB({ id: 'j1', number: 'JC-0001', status: 'delivered', estimate_total: '1800.00' }),
      ],
    });
    await renderWithClient(<VehicleScreen vehicleId="v1" />);
    expect(await screen.findByText('MH12AB1234')).toBeTruthy();
    expect(screen.getByText('Maruti Swift')).toBeTruthy();
    expect(screen.getByTestId('vehicle-owner')).toHaveTextContent(/Asha Patil.*9876543210/);
    expect(screen.getByTestId('vehicle-next-service')).toHaveTextContent(/25 Jun 2027/);
    expect(screen.getByTestId('vehicle-job-j2')).toHaveTextContent(/JC-0002.*Re-work.*Noise again/);
    expect(screen.getByTestId('vehicle-job-j1')).toHaveTextContent(
      /JC-0001.*Delivered.*₹1,800\.00/,
    );
    await fireEvent.press(screen.getByTestId('vehicle-job-j1'));
    expect(router.push).toHaveBeenCalledWith('/m/workshop/jobs/j1');
    await fireEvent.press(screen.getByTestId('vehicle-new-job'));
    expect(router.push).toHaveBeenCalledWith('/m/workshop/new?vehicleId=v1');
    await fireEvent.press(screen.getByTestId('vehicle-edit'));
    expect(router.push).toHaveBeenCalledWith('/m/workshop/vehicles/v1/edit');
  });

  it('archives and restores', async () => {
    fakeTables(from, { vehicles: VEHICLE(), job_board: [] });
    await renderWithClient(<VehicleScreen vehicleId="v1" />);
    await fireEvent.press(await screen.findByTestId('vehicle-archive'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_vehicle_active', {
        p_vehicle_id: 'v1',
        p_active: false,
      }),
    );
  });

  it('an archived vehicle offers restore and no new job', async () => {
    fakeTables(from, { vehicles: VEHICLE({ active: false }), job_board: [] });
    await renderWithClient(<VehicleScreen vehicleId="v1" />);
    expect(await screen.findByText('This vehicle is archived.')).toBeTruthy();
    expect(screen.queryByTestId('vehicle-new-job')).toBeNull();
    await fireEvent.press(screen.getByTestId('vehicle-restore'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_vehicle_active', {
        p_vehicle_id: 'v1',
        p_active: true,
      }),
    );
  });
});
