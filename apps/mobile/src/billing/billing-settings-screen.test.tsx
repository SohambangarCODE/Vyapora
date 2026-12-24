import { QueryClient } from '@tanstack/react-query';
import { financialYear, formatInvoiceNo, toLocalDateString } from '@vyapora/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { BUSINESS, MANAGER, OWNER } from './billing-test-data';
import { BillingSettingsScreen } from './billing-settings-screen';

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
  fakeTables(from, { businesses: BUSINESS(), invoices: [] });
  rpc.mockResolvedValue({ data: null, error: null });
});

describe('BillingSettingsScreen', () => {
  it('loads current settings and saves them through save_billing_settings', async () => {
    await renderWithClient(<BillingSettingsScreen />);
    await waitFor(() =>
      expect(screen.getByTestId('settings-name').props.value).toBe('Speed Garage'),
    );
    expect(screen.getByTestId('settings-address').props.value).toBe('MG Road, Pune');
    await fireEvent.changeText(screen.getByTestId('settings-gstin'), '27abcde1234f1z5');
    await fireEvent(screen.getByTestId('settings-charge-gst'), 'valueChange', true);
    await fireEvent.changeText(screen.getByTestId('settings-upi'), ' SpeedGarage@OKSBI ');
    await fireEvent.changeText(screen.getByTestId('settings-phone'), '020 1234 5678');
    await fireEvent.changeText(screen.getByTestId('settings-footer'), 'Thank you!');
    await fireEvent.press(screen.getByTestId('settings-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_billing_settings', {
        p_business_id: 'biz-1',
        p_name: 'Speed Garage',
        p_address: 'MG Road, Pune',
        p_gstin: '27ABCDE1234F1Z5',
        p_charge_gst: true,
        p_upi_id: 'speedgarage@oksbi',
        p_invoice_phone: '020 1234 5678',
        p_invoice_footer: 'Thank you!',
      }),
    );
    expect(await screen.findByTestId('settings-saved')).toBeTruthy();
  });

  it('Charge GST switch is disabled until a GSTIN is entered', async () => {
    await renderWithClient(<BillingSettingsScreen />);
    await waitFor(() =>
      expect(screen.getByTestId('settings-name').props.value).toBe('Speed Garage'),
    );
    expect(screen.getByTestId('settings-charge-gst').props.disabled).toBe(true);
    await fireEvent.changeText(screen.getByTestId('settings-gstin'), '27ABCDE1234F1Z5');
    expect(screen.getByTestId('settings-charge-gst').props.disabled).toBe(false);
  });

  it('shows GSTIN_INVALID and UPI_ID_INVALID on their fields', async () => {
    await renderWithClient(<BillingSettingsScreen />);
    await waitFor(() =>
      expect(screen.getByTestId('settings-name').props.value).toBe('Speed Garage'),
    );
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'GSTIN_INVALID' } });
    await fireEvent.changeText(screen.getByTestId('settings-gstin'), '27ABCDE1234F1Z5');
    await fireEvent.press(screen.getByTestId('settings-save'));
    expect(await screen.findByText(/This GSTIN does not look right/)).toBeTruthy();
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'UPI_ID_INVALID' } });
    await fireEvent.changeText(screen.getByTestId('settings-upi'), 'shop@upi');
    await fireEvent.press(screen.getByTestId('settings-save'));
    expect(
      await screen.findByText('This UPI ID does not look right (like name@bank).'),
    ).toBeTruthy();
  });

  it('a manager sees a read-only notice instead of the form', async () => {
    (useActiveBusiness as jest.Mock).mockReturnValue(MANAGER);
    await renderWithClient(<BillingSettingsScreen />);
    expect(await screen.findByTestId('settings-owner-only')).toBeTruthy();
    expect(screen.queryByTestId('settings-name')).toBeNull();
  });

  it('Next invoice number: shows the preview INV/<FY>/<n>, saves via set_next_invoice_number, INVOICES_EXIST shown', async () => {
    const fy = financialYear(toLocalDateString());
    await renderWithClient(<BillingSettingsScreen />);
    await fireEvent.changeText(await screen.findByTestId('settings-next-number'), '42');
    expect(screen.getByTestId('settings-next-preview')).toHaveTextContent(
      `First invoice will be ${formatInvoiceNo(fy, 42)}`,
    );
    await fireEvent.press(screen.getByTestId('settings-next-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_next_invoice_number', {
        p_business_id: 'biz-1',
        p_next: 42,
      }),
    );
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'INVOICES_EXIST' } });
    await fireEvent.press(screen.getByTestId('settings-next-save'));
    expect(
      await screen.findByText(
        'Invoices already exist this year, so numbering can no longer be changed.',
      ),
    ).toBeTruthy();
  });

  it('Next invoice number is hidden once this year has an invoice', async () => {
    fakeTables(from, { businesses: BUSINESS(), invoices: [{ id: 'inv-1' }] });
    await renderWithClient(<BillingSettingsScreen />);
    await waitFor(() =>
      expect(screen.getByTestId('settings-name').props.value).toBe('Speed Garage'),
    );
    await waitFor(() => expect(screen.queryByTestId('settings-next-number')).toBeNull());
  });
  it('saving refreshes the business name shown on home and in the switcher', async () => {
    const spy = jest.spyOn(QueryClient.prototype, 'invalidateQueries');
    await renderWithClient(<BillingSettingsScreen />);
    await waitFor(() =>
      expect(screen.getByTestId('settings-name').props.value).toBe('Speed Garage'),
    );
    await fireEvent.press(screen.getByTestId('settings-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_billing_settings', expect.anything()),
    );
    await waitFor(() => expect(spy).toHaveBeenCalledWith({ queryKey: ['my-businesses'] }));
    expect(spy).toHaveBeenCalledWith({ queryKey: ['business-details', 'biz-1'] });
    spy.mockRestore();
  });
});
