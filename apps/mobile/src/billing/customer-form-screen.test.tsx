import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { Alert } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { CUSTOMER, OWNER } from './billing-test-data';
import { CustomerFormScreen } from './customer-form-screen';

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
  fakeTables(from, { customer_dues: CUSTOMER() });
  rpc.mockResolvedValue({ data: 'c-new', error: null });
});

describe('CustomerFormScreen', () => {
  it('saves a customer with a normalised phone; PHONE_TAKEN shown on the phone field', async () => {
    await renderWithClient(<CustomerFormScreen />);
    await fireEvent.changeText(screen.getByTestId('customer-name'), ' Asha Patil ');
    await fireEvent.changeText(screen.getByTestId('customer-phone'), '+91 98765-43210');
    await fireEvent.press(screen.getByTestId('customer-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_customer', {
        p_business_id: 'biz-1',
        p_customer_id: null,
        p_name: 'Asha Patil',
        p_phone: '9876543210',
        p_gstin: null,
        p_address: null,
        p_note: null,
      }),
    );
    expect(router.replace).toHaveBeenCalledWith('/m/customers/c-new');
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'PHONE_TAKEN' } });
    await fireEvent.press(screen.getByTestId('customer-save'));
    expect(await screen.findByText('Another customer already has this phone number.')).toBeTruthy();
  });

  it('a wrong phone is caught before saving', async () => {
    await renderWithClient(<CustomerFormScreen />);
    await fireEvent.changeText(screen.getByTestId('customer-name'), 'Asha Patil');
    await fireEvent.changeText(screen.getByTestId('customer-phone'), '12345');
    await fireEvent.press(screen.getByTestId('customer-save'));
    expect(await screen.findByText('Enter a 10-digit mobile number.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('edits an existing customer and goes back', async () => {
    await renderWithClient(<CustomerFormScreen customerId="c1" />);
    await waitFor(() => expect(screen.getByTestId('customer-name').props.value).toBe('Asha Patil'));
    await fireEvent.changeText(screen.getByTestId('customer-address'), 'Kothrud');
    await fireEvent.press(screen.getByTestId('customer-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'save_customer',
        expect.objectContaining({
          p_customer_id: 'c1',
          p_address: 'Kothrud',
          p_phone: '9876543210',
        }),
      ),
    );
    expect(router.back).toHaveBeenCalled();
  });

  it('archive asks to confirm and calls set_customer_active false', async () => {
    const alert = jest
      .spyOn(Alert, 'alert')
      .mockImplementation((_t, _m, buttons) => buttons?.[1]?.onPress?.());
    await renderWithClient(<CustomerFormScreen customerId="c1" />);
    await fireEvent.press(await screen.findByTestId('customer-archive'));
    expect(alert).toHaveBeenCalled();
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_customer_active', {
        p_customer_id: 'c1',
        p_active: false,
      }),
    );
  });
});
