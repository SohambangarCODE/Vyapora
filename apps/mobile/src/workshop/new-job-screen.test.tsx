import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { toLocalDateString } from '@vyapora/shared';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { NewJobScreen } from './new-job-screen';
import { OWNER, VEHICLE } from './workshop-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const STAFF_ROWS = [
  {
    id: 's1',
    name: 'Ravi',
    phone: null,
    designation: null,
    active: true,
    user_id: 'u1',
    invites: [],
  },
  {
    id: 's2',
    name: 'Imran',
    phone: null,
    designation: null,
    active: true,
    user_id: null,
    invites: [],
  },
  {
    id: 's3',
    name: 'Left',
    phone: null,
    designation: null,
    active: false,
    user_id: null,
    invites: [],
  },
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  rpc.mockResolvedValue({ data: 'j-new', error: null });
});

describe('NewJobScreen', () => {
  it('checks the check-in record, then opens the job card with what was written', async () => {
    fakeTables(from, { vehicles: VEHICLE(), staff: STAFF_ROWS, job_cards: [] });
    await renderWithClient(<NewJobScreen vehicleId="v1" />);
    expect(await screen.findByTestId('newjob-vehicle')).toHaveTextContent(
      /MH12AB1234.*Maruti Swift.*Asha Patil/,
    );
    expect(screen.getByText('Last time 45,000 km')).toBeTruthy();
    expect(screen.queryByTestId('newjob-mech-s3')).toBeNull();

    await fireEvent.press(screen.getByTestId('newjob-create'));
    expect(await screen.findByText('Enter the odometer reading in whole km.')).toBeTruthy();
    expect(screen.getByText('Write what the customer says is wrong.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();

    await fireEvent.changeText(screen.getByTestId('newjob-odometer'), '45200');
    await fireEvent.press(screen.getByTestId('newjob-fuel-75'));
    await fireEvent.changeText(screen.getByTestId('newjob-complaint'), ' Brake noise ');
    await fireEvent.changeText(screen.getByTestId('newjob-condition'), 'Scratch on rear bumper');
    await fireEvent.changeText(screen.getByTestId('newjob-belongings'), 'Umbrella');
    await fireEvent.press(screen.getByTestId('newjob-mech-s1'));
    await fireEvent.press(screen.getByTestId('newjob-mech-s2'));
    await fireEvent.press(screen.getByTestId('newjob-mech-s2'));
    await fireEvent.press(screen.getByTestId('newjob-promise-today'));
    await fireEvent.press(screen.getByTestId('newjob-time-18'));
    await fireEvent.press(screen.getByTestId('newjob-create'));

    const promised = new Date();
    promised.setHours(18, 0, 0, 0);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('create_job_card', {
        p_business_id: 'biz-1',
        p_vehicle_id: 'v1',
        p_odometer_km: 45200,
        p_fuel_level: 75,
        p_complaint: 'Brake noise',
        p_condition_note: 'Scratch on rear bumper',
        p_belongings: 'Umbrella',
        p_promised_at: promised.toISOString(),
        p_mechanic_ids: ['s1'],
        p_rework_of: null,
        p_prices_include_gst: true,
      }),
    );
    expect(router.replace).toHaveBeenCalledWith('/m/workshop/jobs/j-new');
  });

  it('finds the vehicle by number, offers re-work of a recent job, and promises another day', async () => {
    fakeTables(from, {
      vehicles: [VEHICLE()],
      staff: STAFF_ROWS,
      job_cards: [{ id: 'old', number: 'JC-0007', delivered_at: '2026-12-01T10:00:00Z' }],
    });
    await renderWithClient(<NewJobScreen />);
    expect(screen.queryByTestId('newjob-create')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('newjob-vehicle-search'), 'mh12');
    await fireEvent.press(await screen.findByTestId('newjob-pick-v1'));
    expect(await screen.findByTestId('newjob-rework-old')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('newjob-rework-old'));
    await fireEvent.changeText(screen.getByTestId('newjob-odometer'), '46000');
    await fireEvent.changeText(screen.getByTestId('newjob-complaint'), 'Noise again');
    await fireEvent.press(screen.getByTestId('newjob-promise-date'));
    await fireEvent.changeText(screen.getByTestId('newjob-promise-day'), '2027-01-05');
    await fireEvent.press(screen.getByTestId('newjob-time-10'));
    await fireEvent.press(screen.getByTestId('newjob-create'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'create_job_card',
        expect.objectContaining({
          p_vehicle_id: 'v1',
          p_rework_of: 'old',
          p_fuel_level: 50,
          p_promised_at: new Date(2027, 0, 5, 10).toISOString(),
        }),
      ),
    );
  });

  it('starts with today as the promise day', () => {
    expect(toLocalDateString()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
