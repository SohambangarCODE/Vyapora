import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { JobBoardScreen } from './job-board-screen';
import { JOB, OWNER } from './workshop-test-data';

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

describe('JobBoardScreen', () => {
  it('shows cars in the workshop with status, overdue, needs-OK and estimate; opens a job', async () => {
    from.mockReturnValue(
      fakeQuery([
        JOB({
          status: 'in_progress',
          promised_at: '2026-01-01T12:30:00Z',
          needs_ok: 2,
          estimate_total: '1200.00',
        }),
        JOB({
          id: 'j2',
          number: 'JC-0002',
          status: 'ready',
          mechanic_names: [],
          promised_at: '2999-01-01T12:30:00Z',
        }),
      ]),
    );
    await renderWithClient(<JobBoardScreen />);
    const first = await screen.findByTestId('job-row-j1');
    expect(first).toHaveTextContent(
      /JC-0001.*Being worked on.*MH12AB1234.*Maruti Swift.*Asha Patil/,
    );
    expect(screen.getByTestId('job-overdue-j1')).toHaveTextContent('Overdue');
    expect(screen.getByTestId('job-needs-ok-j1')).toHaveTextContent('Needs OK');
    expect(first).toHaveTextContent(/₹1,200\.00/);
    expect(first).toHaveTextContent(/Ravi/);
    expect(screen.queryByTestId('job-overdue-j2')).toBeNull();
    expect(screen.getByTestId('job-row-j2')).toHaveTextContent(/No mechanic yet/);
    expect(from).toHaveBeenCalledWith('job_board');
    await fireEvent.press(first);
    expect(router.push).toHaveBeenCalledWith('/m/workshop/jobs/j1');
  });

  it('filters ready and closed jobs, searches, and links to new job, vehicles and service due', async () => {
    const q = fakeQuery([]);
    from.mockReturnValue(q);
    await renderWithClient(<JobBoardScreen />);
    expect(await screen.findByText('No cars in the workshop.')).toBeTruthy();
    expect(q.in).toHaveBeenCalledWith('status', ['open', 'in_progress', 'ready']);
    await fireEvent.press(screen.getByTestId('board-filter-ready'));
    await waitFor(() => expect(q.in).toHaveBeenCalledWith('status', ['ready']));
    await fireEvent.press(screen.getByTestId('board-filter-closed'));
    await waitFor(() => expect(q.in).toHaveBeenCalledWith('status', ['delivered', 'cancelled']));
    await fireEvent.changeText(screen.getByTestId('board-search'), 'asha');
    await waitFor(() =>
      expect(q.or).toHaveBeenCalledWith(
        'number.ilike.%asha%,reg_no.ilike.%ASHA%,customer_name.ilike.%asha%,customer_phone.ilike.%asha%',
      ),
    );
    expect(await screen.findByText('No jobs match.')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('board-new-job'));
    expect(router.push).toHaveBeenCalledWith('/m/workshop/new');
    await fireEvent.press(screen.getByTestId('board-vehicles'));
    expect(router.push).toHaveBeenCalledWith('/m/workshop/vehicles');
    await fireEvent.press(screen.getByTestId('board-service-due'));
    expect(router.push).toHaveBeenCalledWith('/m/workshop/service-due');
  });
});
