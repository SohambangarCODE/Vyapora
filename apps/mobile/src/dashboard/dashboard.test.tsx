import { MODULES, type ModuleKey } from '@vyapora/modules';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { DAY_BATCH, rpcByName } from '@/tuition/tuition-test-data';
import { OwnerDashboard } from './owner-dashboard';
import { StaffDashboard } from './staff-dashboard';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), navigate: jest.fn() } }));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const mods = (...keys: ModuleKey[]) => keys.map((k) => MODULES[k]);
const BOARD = [
  { status: 'in', late_minutes: 12 },
  { status: 'present', late_minutes: 0 },
  { status: 'absent', late_minutes: 0 },
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
});

describe('OwnerDashboard', () => {
  it("leads a tuition owner with today's batches, fees and tuition actions", async () => {
    const biz = { id: 'biz-1', name: 'Bright Classes', type: 'tuition', role: 'owner', staffId: null };
    (useActiveBusiness as jest.Mock).mockReturnValue(biz);
    fakeTables(from, { business_modules: [{ module_key: 'tuition' }, { module_key: 'staff' }, { module_key: 'attendance' }] });
    rpcByName(rpc, {
      tuition_today: { date: '2026-12-26', holiday: null, batches: [DAY_BATCH(), DAY_BATCH({ id: 'b2', marked: true })], unmarked: 1, due_total: 4500, due_students: 3, collected_month: 12000, students: 40 },
      attendance_board: BOARD,
    });
    await renderWithClient(<OwnerDashboard businessId="biz-1" type="tuition" modules={mods('staff', 'attendance', 'tuition')} />);
    expect(await screen.findByTestId('tuition-today-card')).toHaveTextContent(/Batches today 2 · Not marked 1.*40 students/);
    expect(screen.getByTestId('tuition-fees-card')).toHaveTextContent(/Fees due ₹4,500\.00 from 3 students.*Collected this month ₹12,000\.00/);
    expect(await screen.findByTestId('staff-today-card')).toHaveTextContent(/^Staff today: 2 in · 1 late · 1 absent/);
    expect(screen.queryByTestId('quick-new-job')).toBeNull();
    await fireEvent.press(screen.getByTestId('quick-add-student'));
    expect(router.push).toHaveBeenCalledWith('/m/tuition/students/new');
    await fireEvent.press(screen.getByTestId('tuition-fees-card'));
    expect(router.push).toHaveBeenCalledWith('/m/tuition/dues');
  });

  it('counts one student as "1 student"', async () => {
    (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Bright Classes', type: 'tuition', role: 'owner', staffId: null });
    fakeTables(from, { business_modules: [{ module_key: 'tuition' }] });
    rpcByName(rpc, {
      tuition_today: { date: '2026-12-26', holiday: null, batches: [], unmarked: 0, due_total: 1500, due_students: 1, collected_month: 0, students: 1 },
    });
    await renderWithClient(<OwnerDashboard businessId="biz-1" type="tuition" modules={mods('tuition')} />);
    expect(await screen.findByTestId('tuition-today-card')).toHaveTextContent(/1 student · open Tuition/);
    expect(screen.getByTestId('tuition-fees-card')).toHaveTextContent(/from 1 student(?!s)/);
  });

  it('gives a workshop owner job-card actions and no tuition cards', async () => {
    const biz = { id: 'biz-1', name: 'Speed Garage', type: 'workshop', role: 'owner', staffId: null };
    (useActiveBusiness as jest.Mock).mockReturnValue(biz);
    fakeTables(from, { business_modules: [{ module_key: 'workshop' }, { module_key: 'invoices' }], job_board: [] });
    rpcByName(rpc, {});
    await renderWithClient(<OwnerDashboard businessId="biz-1" type="workshop" modules={mods('customers', 'invoices', 'workshop')} />);
    expect(await screen.findByTestId('quick-new-job')).toBeTruthy();
    expect(screen.getByTestId('quick-service-due')).toBeTruthy();
    expect(screen.getByTestId('quick-new-invoice')).toBeTruthy();
    expect(screen.queryByTestId('tuition-today-card')).toBeNull();
    expect(rpc).not.toHaveBeenCalledWith('tuition_today', expect.anything());
    await fireEvent.press(screen.getByTestId('quick-new-job'));
    expect(router.push).toHaveBeenCalledWith('/m/workshop/new');
  });
});

describe('StaffDashboard', () => {
  it("shows a teacher today's batches with a button to mark attendance", async () => {
    rpcByName(rpc, { my_batches: [DAY_BATCH()] });
    await renderWithClient(<StaffDashboard businessId="biz-1" modules={mods('attendance', 'tuition')} />);
    expect(await screen.findByTestId('day-batch-b1')).toHaveTextContent(/5:00 pm.*Maths 10.*Not marked yet/);
    await fireEvent.press(screen.getByTestId('day-batch-mark-b1'));
    expect(router.push).toHaveBeenCalledWith('/m/tuition/batches/b1/attendance?name=Maths%2010');
    expect(rpc).not.toHaveBeenCalledWith('my_jobs', expect.anything());
  });

  it("shows a mechanic how many jobs they have open", async () => {
    rpcByName(rpc, { my_jobs: [{ id: 'j1' }, { id: 'j2' }] });
    await renderWithClient(<StaffDashboard businessId="biz-1" modules={mods('attendance', 'workshop')} />);
    await waitFor(() => expect(screen.getByTestId('my-jobs-card')).toHaveTextContent(/^My jobs: 2 open/));
    expect(screen.queryByTestId('my-batches-today')).toBeNull();
  });
});
