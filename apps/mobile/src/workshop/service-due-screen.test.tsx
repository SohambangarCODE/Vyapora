import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { ServiceDueScreen } from './service-due-screen';
import { DUE, OWNER } from './workshop-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));
jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

const rpc = supabase.rpc as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
});

describe('ServiceDueScreen', () => {
  it('lists cars due, sends a WhatsApp reminder and marks them reminded', async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === 'service_due'
        ? {
            data: [DUE(), DUE({ id: 'v2', reg_no: 'KA01MJ9999', customer_phone: null })],
            error: null,
          }
        : { data: null, error: null },
    );
    await renderWithClient(<ServiceDueScreen />);
    expect(await screen.findByTestId('due-row-v1')).toHaveTextContent(
      /MH12AB1234.*Asha Patil.*Due 28 Dec 2026/,
    );
    expect(rpc).toHaveBeenCalledWith('service_due', { p_business_id: 'biz-1' });
    await fireEvent.press(screen.getByTestId('due-remind-v1'));
    const url = (Linking.openURL as jest.Mock).mock.calls[0][0] as string;
    expect(url).toMatch(/^https:\/\/wa\.me\/919876543210\?text=/);
    expect(decodeURIComponent(url.split('text=')[1]!)).toBe(
      'Hello Asha Patil, your Maruti Swift (MH12AB1234) is due for service on 28 Dec 2026. Reply to book a time. – Speed Garage',
    );
    expect(screen.queryByTestId('due-remind-v2')).toBeNull();
    await fireEvent.press(screen.getByTestId('due-mark-v1'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('mark_vehicle_reminded', { p_vehicle_id: 'v1' }),
    );
  });

  it('says when nothing is due', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await renderWithClient(<ServiceDueScreen />);
    expect(await screen.findByText('No cars are due for service.')).toBeTruthy();
  });
});
