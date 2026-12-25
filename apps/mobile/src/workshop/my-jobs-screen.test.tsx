import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { takeJobPhoto, uploadJobPhoto } from './job-photo-file';
import { MyJobsScreen } from './my-jobs-screen';
import { WorkshopHome } from './workshop-home';
import { OWNER, STAFF } from './workshop-test-data';

jest.mock('@/lib/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn(), storage: { from: jest.fn() } },
}));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-2' }));
jest.mock('./job-photo-file', () => ({ takeJobPhoto: jest.fn(), uploadJobPhoto: jest.fn() }));

const rpc = supabase.rpc as jest.Mock;
const from = supabase.from as jest.Mock;
const MY = (over: Record<string, unknown> = {}) => ({
  id: 'j1',
  number: 'JC-0001',
  status: 'open',
  reg_no: 'MH12AB1234',
  make: 'Maruti',
  model: 'Swift',
  complaint: 'Brake noise',
  condition_note: 'Scratch on rear bumper',
  belongings: 'Umbrella',
  odometer_km: 45200,
  fuel_level: 50,
  promised_at: null,
  note: 'Call before 5',
  lines: [
    { description: 'Brake pad set', qty: 2, unit: 'set', kind: 'part' },
    { description: 'Brake service', qty: 1, unit: null, kind: 'labour' },
  ],
  photos: [],
  ...over,
});

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(STAFF);
  (supabase.storage.from as jest.Mock).mockReturnValue({
    createSignedUrls: jest.fn(async () => ({ data: [], error: null })),
  });
});

describe('MyJobsScreen', () => {
  it('shows my jobs with the work to do and no prices; start, ready and back to work', async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === 'my_jobs'
        ? {
            data: [
              MY(),
              MY({ id: 'j2', number: 'JC-0002', status: 'in_progress', lines: [] }),
              MY({ id: 'j3', number: 'JC-0003', status: 'ready' }),
            ],
            error: null,
          }
        : { data: null, error: null },
    );
    await renderWithClient(<MyJobsScreen />);
    const card = await screen.findByTestId('mine-j1');
    expect(rpc).toHaveBeenCalledWith('my_jobs', { p_business_id: 'biz-1' });
    expect(card).toHaveTextContent(/JC-0001.*Waiting.*MH12AB1234.*Maruti Swift/);
    expect(card).toHaveTextContent(/Brake noise.*Scratch on rear bumper.*Umbrella/);
    expect(card).toHaveTextContent(/Brake pad set · 2 set/);
    expect(card).toHaveTextContent(/Call before 5/);
    expect(screen.getByTestId('mine-j2')).toHaveTextContent(/Ask the manager what to do\./);
    expect(screen.queryByText(/₹/)).toBeNull();

    await fireEvent.press(screen.getByTestId('mine-start-j1'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_job_status', {
        p_job_id: 'j1',
        p_status: 'in_progress',
      }),
    );
    await fireEvent.press(screen.getByTestId('mine-ready-j2'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_job_status', { p_job_id: 'j2', p_status: 'ready' }),
    );
    await fireEvent.press(screen.getByTestId('mine-back-j3'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_job_status', {
        p_job_id: 'j3',
        p_status: 'in_progress',
      }),
    );
  });

  it('adds a photo of the work', async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === 'my_jobs' ? { data: [MY()], error: null } : { data: 'p1', error: null },
    );
    (takeJobPhoto as jest.Mock).mockResolvedValue('file://w.jpg');
    (uploadJobPhoto as jest.Mock).mockResolvedValue({ error: null });
    await renderWithClient(<MyJobsScreen />);
    await fireEvent.press(await screen.findByTestId('job-photo-add-work'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('add_job_photo', {
        p_job_id: 'j1',
        p_path: 'biz-1/j1/uuid-2.jpg',
        p_stage: 'work',
      }),
    );
  });

  it('says so when nothing is assigned', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await renderWithClient(<MyJobsScreen />);
    expect(await screen.findByText('No jobs are assigned to you.')).toBeTruthy();
  });
});

describe('WorkshopHome', () => {
  it('mechanics get their jobs; owners get the board', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    const { unmount } = await renderWithClient(<WorkshopHome />);
    expect(await screen.findByText('My jobs')).toBeTruthy();
    unmount();
    (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
    from.mockReturnValue(fakeQuery([]));
    await renderWithClient(<WorkshopHome />);
    expect(await screen.findByTestId('board-new-job')).toBeTruthy();
  });
});
