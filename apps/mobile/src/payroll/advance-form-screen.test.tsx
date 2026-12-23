import { monthStart, toLocalDateString } from '@vyapora/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { AdvanceFormScreen } from './advance-form-screen';
import { takeSlipPhoto, uploadSlip } from './slip-photo';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { back: jest.fn() } }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));
jest.mock('./slip-photo', () => ({ takeSlipPhoto: jest.fn(), uploadSlip: jest.fn() }));

const rpc = supabase.rpc as jest.Mock;
const STAFF = { id: 's1', business_id: 'biz-1', name: 'Ravi Kumar' };

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  rpc.mockImplementation(async (fn: string) =>
    fn === 'record_advance' ? { data: 'adv-1', error: null } : { data: null, error: null },
  );
  fakeTables(supabase.from as jest.Mock, { staff: STAFF });
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role: 'owner',
    staffId: null,
  });
});

describe('AdvanceFormScreen', () => {
  it('owner records a full-recovery advance; the RPC gets this month as start month', async () => {
    await renderWithClient(<AdvanceFormScreen staffId="s1" />);
    await fireEvent.changeText(await screen.findByTestId('advance-amount'), '5000');
    await fireEvent.press(screen.getByTestId('advance-via-upi'));
    await fireEvent.changeText(screen.getByTestId('advance-note'), 'Medical');
    await fireEvent.press(screen.getByTestId('save-advance'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('record_advance', {
        p_staff_id: 's1',
        p_amount: 5000,
        p_given_on: toLocalDateString(),
        p_paid_via: 'upi',
        p_note: 'Medical',
        p_recovery_mode: 'full',
        p_instalment_amount: null,
        p_start_month: monthStart(toLocalDateString()),
      }),
    );
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it("instalments: 'split over 3 months' fills 1667 for 5000", async () => {
    await renderWithClient(<AdvanceFormScreen staffId="s1" />);
    await fireEvent.changeText(await screen.findByTestId('advance-amount'), '5000');
    await fireEvent.press(screen.getByTestId('advance-mode-instalment'));
    await fireEvent.press(screen.getByTestId('advance-split-3'));
    expect(screen.getByTestId('advance-instalment')).toHaveProp('value', '1667');
    await fireEvent.press(screen.getByTestId('save-advance'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'record_advance',
        expect.objectContaining({ p_recovery_mode: 'instalment', p_instalment_amount: 1667 }),
      ),
    );
  });

  it('an instalment advance without a monthly amount is not sent', async () => {
    await renderWithClient(<AdvanceFormScreen staffId="s1" />);
    await fireEvent.changeText(await screen.findByTestId('advance-amount'), '5000');
    await fireEvent.press(screen.getByTestId('advance-mode-instalment'));
    await fireEvent.press(screen.getByTestId('save-advance'));
    expect(await screen.findByText(i18n.t('errors.instalmentRequired'))).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it("a slip photo is uploaded to the advance's own path and linked; an upload failure still records the advance", async () => {
    (takeSlipPhoto as jest.Mock).mockResolvedValue('file:///slip.jpg');
    (uploadSlip as jest.Mock).mockResolvedValueOnce({ error: null });
    await renderWithClient(<AdvanceFormScreen staffId="s1" />);
    await fireEvent.changeText(await screen.findByTestId('advance-amount'), '500');
    await fireEvent.press(screen.getByTestId('advance-slip'));
    await fireEvent.press(await screen.findByTestId('save-advance'));
    await waitFor(() =>
      expect(uploadSlip).toHaveBeenCalledWith('biz-1/s1/adv-1.jpg', 'file:///slip.jpg'),
    );
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_advance_slip', {
        p_advance_id: 'adv-1',
        p_slip_path: 'biz-1/s1/adv-1.jpg',
      }),
    );
    await waitFor(() => expect(router.back).toHaveBeenCalled());
  });

  it('when the slip upload fails the advance stays recorded and a note says the slip was not saved', async () => {
    (takeSlipPhoto as jest.Mock).mockResolvedValue('file:///slip.jpg');
    (uploadSlip as jest.Mock).mockResolvedValueOnce({
      error: { message: 'Network request failed' },
    });
    await renderWithClient(<AdvanceFormScreen staffId="s1" />);
    await fireEvent.changeText(await screen.findByTestId('advance-amount'), '500');
    await fireEvent.press(screen.getByTestId('advance-slip'));
    await fireEvent.press(await screen.findByTestId('save-advance'));
    expect(await screen.findByText(i18n.t('advances.slipNotSaved'))).toBeTruthy();
    expect(rpc).toHaveBeenCalledWith('record_advance', expect.anything());
    expect(rpc).not.toHaveBeenCalledWith('set_advance_slip', expect.anything());
    expect(router.back).not.toHaveBeenCalled();
  });

  it('a server error is shown in plain words', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'MODULE_DISABLED' } });
    await renderWithClient(<AdvanceFormScreen staffId="s1" />);
    await fireEvent.changeText(await screen.findByTestId('advance-amount'), '500');
    await fireEvent.press(screen.getByTestId('save-advance'));
    expect(await screen.findByText(i18n.t('errors.moduleDisabled'))).toBeTruthy();
  });
});
