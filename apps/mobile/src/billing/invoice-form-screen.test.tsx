import { formatMoney } from '@vyapora/payroll';
import { invoiceTotals, toLocalDateString } from '@vyapora/shared';
import { act, fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { ITEM } from '@/inventory/inventory-test-data';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { BUSINESS, CUSTOMER, MANAGER, OWNER } from './billing-test-data';
import { InvoiceFormScreen } from './invoice-form-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const GST_BIZ = BUSINESS({ gstin: '27ABCDE1234F1Z5', charge_gst: true, upi_id: 'shop@oksbi' });
const ITEMS = [
  ITEM({ id: 'i1', name: 'Engine oil', unit: 'l', sale_price: 450, gst_rate: 18, hsn: '2710' }),
  ITEM({ id: 'i2', name: 'Old filter', unit: 'pcs', active: false }),
];
const ALL_MODULES = ['customers', 'invoices', 'inventory', 'reports'].map((k) => ({
  module_key: k,
}));

function setup(o: { business?: unknown; modules?: unknown[]; customer?: unknown } = {}) {
  from.mockImplementation((table: string) => {
    if (table === 'businesses') return fakeQuery(o.business ?? GST_BIZ);
    if (table === 'business_modules') return fakeQuery(o.modules ?? ALL_MODULES);
    if (table === 'items') return fakeQuery(ITEMS);
    if (table === 'customer_dues') {
      const q = fakeQuery([CUSTOMER(), CUSTOMER({ id: 'c2', name: 'Ravi Kumar', due: 0 })]);
      q.maybeSingle = jest.fn(() => fakeQuery(o.customer ?? CUSTOMER()));
      return q;
    }
    return fakeQuery([]);
  });
}

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  setup();
  rpc.mockImplementation(async (fn: string) =>
    fn === 'create_invoice'
      ? { data: 'inv-new', error: null }
      : fn === 'save_customer'
        ? { data: 'c-new', error: null }
        : { data: null, error: null },
  );
});

async function addItem(itemId: string, index: number, qty: string) {
  await fireEvent.press(await screen.findByTestId('invoice-add-item'));
  await fireEvent.press(await screen.findByTestId(`pick-item-${itemId}`));
  await fireEvent.changeText(screen.getByTestId(`line-qty-${index}`), qty);
}
async function addText(index: number, description: string, qty: string, rate: string) {
  await fireEvent.press(await screen.findByTestId('invoice-add-text'));
  await fireEvent.changeText(screen.getByTestId(`line-desc-${index}`), description);
  await fireEvent.changeText(screen.getByTestId(`line-qty-${index}`), qty);
  await fireEvent.changeText(screen.getByTestId(`line-rate-${index}`), rate);
}
async function pickCustomer(id: string) {
  await fireEvent.press(await screen.findByTestId('invoice-customer'));
  await fireEvent.press(await screen.findByTestId(`pick-customer-${id}`));
}

describe('InvoiceFormScreen', () => {
  it('adds an item line pre-filled with sale price, GST rate and HSN, and a free-text line', async () => {
    await renderWithClient(<InvoiceFormScreen />);
    await fireEvent.press(await screen.findByTestId('invoice-add-item'));
    expect(screen.queryByTestId('pick-item-i2')).toBeNull();
    await fireEvent.press(await screen.findByTestId('pick-item-i1'));
    expect(screen.getByTestId('line-0')).toHaveTextContent(/Engine oil/);
    expect(screen.getByTestId('line-rate-0').props.value).toBe('450');
    expect(screen.getByTestId('line-gst-0-18').props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByTestId('line-hsn-0').props.value).toBe('2710');
    await addText(1, 'Labour', '1', '200');
    expect(screen.getByTestId('line-desc-1').props.value).toBe('Labour');
    expect(screen.getByTestId('line-gst-1-0').props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it('live totals equal invoiceTotals for the lines (subtotal, CGST, SGST, round off, total)', async () => {
    await renderWithClient(<InvoiceFormScreen />);
    await addItem('i1', 0, '2');
    await addText(1, 'Labour', '1', '99.99');
    await fireEvent.press(screen.getByTestId('line-gst-1-5'));
    const e = invoiceTotals(
      [
        { qty: 2, rate: 450, discount: 0, gstRate: 18 },
        { qty: 1, rate: 99.99, discount: 0, gstRate: 5 },
      ],
      { chargeGst: true, pricesIncludeGst: true },
    );
    expect(screen.getByTestId('total-subtotal')).toHaveTextContent(formatMoney(e.subtotal));
    expect(screen.getByTestId('total-cgst')).toHaveTextContent(formatMoney(e.cgst));
    expect(screen.getByTestId('total-sgst')).toHaveTextContent(formatMoney(e.sgst));
    expect(screen.getByTestId('total-roundoff')).toHaveTextContent(formatMoney(e.roundOff));
    expect(screen.getByTestId('total-grand')).toHaveTextContent(formatMoney(e.grandTotal));
    await fireEvent.changeText(screen.getByTestId('line-discount-0'), '50');
    const d = invoiceTotals(
      [
        { qty: 2, rate: 450, discount: 50, gstRate: 18 },
        { qty: 1, rate: 99.99, discount: 0, gstRate: 5 },
      ],
      { chargeGst: true, pricesIncludeGst: true },
    );
    expect(screen.getByTestId('total-grand')).toHaveTextContent(formatMoney(d.grandTotal));
  });

  it('the prices-include-GST switch is shown only when GST is charged and changes the totals', async () => {
    await renderWithClient(<InvoiceFormScreen />);
    await addItem('i1', 0, '1');
    expect(screen.getByTestId('total-grand')).toHaveTextContent('₹450.00');
    await fireEvent(screen.getByTestId('invoice-include-gst'), 'valueChange', false);
    expect(screen.getByTestId('total-grand')).toHaveTextContent('₹531.00');
  });

  it('without GST there is no switch, no CGST/SGST and no GST chips', async () => {
    setup({ business: BUSINESS() });
    await renderWithClient(<InvoiceFormScreen />);
    await addItem('i1', 0, '1');
    expect(screen.queryByTestId('invoice-include-gst')).toBeNull();
    expect(screen.queryByTestId('total-cgst')).toBeNull();
    expect(screen.queryByTestId('line-gst-0-18')).toBeNull();
    expect(screen.getByTestId('total-grand')).toHaveTextContent('₹450.00');
  });

  it('item lines are not offered when inventory is off (tuition)', async () => {
    setup({ modules: [{ module_key: 'invoices' }, { module_key: 'customers' }] });
    await renderWithClient(<InvoiceFormScreen />);
    await waitFor(() => expect(from).toHaveBeenCalledWith('business_modules'));
    expect(await screen.findByTestId('invoice-add-text')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('invoice-include-gst')).toBeTruthy());
    expect(screen.queryByTestId('invoice-add-item')).toBeNull();
    expect(from).not.toHaveBeenCalledWith('items');
  });

  it('walk-in: Part and None are disabled; choosing a customer enables them', async () => {
    await renderWithClient(<InvoiceFormScreen />);
    expect(await screen.findByTestId('invoice-customer')).toHaveTextContent(/Walk-in/);
    expect(screen.getByTestId('invoice-pay-mode-full').props.accessibilityState).toMatchObject({
      selected: true,
    });
    expect(screen.getByTestId('invoice-pay-mode-part').props.accessibilityState).toMatchObject({
      disabled: true,
    });
    expect(screen.getByTestId('invoice-pay-mode-none').props.accessibilityState).toMatchObject({
      disabled: true,
    });
    await pickCustomer('c1');
    expect(screen.getByTestId('invoice-customer')).toHaveTextContent(/Asha Patil/);
    expect(screen.getByTestId('invoice-pay-mode-none').props.accessibilityState).toMatchObject({
      disabled: false,
    });
    await fireEvent.press(screen.getByTestId('invoice-pay-mode-none'));
    expect(screen.queryByTestId('invoice-pay-method-cash')).toBeNull();
    await fireEvent.press(screen.getByTestId('invoice-customer'));
    await fireEvent.press(await screen.findByTestId('pick-walk-in'));
    expect(screen.getByTestId('invoice-pay-mode-full').props.accessibilityState).toMatchObject({
      selected: true,
    });
  });

  it('saves through create_invoice with p_lines in the documented shape and opens the invoice', async () => {
    await renderWithClient(<InvoiceFormScreen />);
    await pickCustomer('c1');
    await addItem('i1', 0, '2');
    await fireEvent.changeText(screen.getByTestId('line-discount-0'), '10');
    await addText(1, ' Labour ', '1.5', '200');
    await fireEvent.press(screen.getByTestId('line-gst-1-18'));
    await fireEvent.changeText(screen.getByTestId('line-hsn-1'), '9987');
    await fireEvent.press(screen.getByTestId('invoice-pay-mode-part'));
    await fireEvent.changeText(screen.getByTestId('invoice-pay-amount'), '500');
    await fireEvent.press(screen.getByTestId('invoice-pay-method-upi'));
    await fireEvent.changeText(screen.getByTestId('invoice-note'), 'Service at 40,000 km');
    await fireEvent.press(screen.getByTestId('invoice-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('create_invoice', {
        p_business_id: 'biz-1',
        p_customer_id: 'c1',
        p_invoice_date: toLocalDateString(),
        p_prices_include_gst: true,
        p_note: 'Service at 40,000 km',
        p_lines: [
          {
            item_id: 'i1',
            description: null,
            unit: null,
            hsn: '2710',
            qty: 2,
            rate: 450,
            discount: 10,
            gst_rate: 18,
          },
          {
            item_id: null,
            description: 'Labour',
            unit: null,
            hsn: '9987',
            qty: 1.5,
            rate: 200,
            discount: 0,
            gst_rate: 18,
          },
        ],
        p_payment_mode: 'part',
        p_payment_amount: 500,
        p_payment_method: 'upi',
      }),
    );
    expect(router.replace).toHaveBeenCalledWith('/m/invoices/inv-new');
  });

  it('refuses a line with a bad quantity or a discount above the amount before calling the server', async () => {
    await renderWithClient(<InvoiceFormScreen />);
    await addItem('i1', 0, '0');
    await fireEvent.press(screen.getByTestId('invoice-save'));
    expect(await screen.findByText(/Enter a quantity above 0/)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('line-qty-0'), '1');
    await fireEvent.changeText(screen.getByTestId('line-discount-0'), '451');
    await fireEvent.press(screen.getByTestId('invoice-save'));
    expect(
      await screen.findByText("The discount can't be more than the line amount."),
    ).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('create_invoice', expect.anything());
  });

  it('a ?customer= param preselects the customer; a new customer can be created inline', async () => {
    await renderWithClient(<InvoiceFormScreen customerId="c1" />);
    await waitFor(() =>
      expect(screen.getByTestId('invoice-customer')).toHaveTextContent(/Asha Patil/),
    );
    await fireEvent.press(screen.getByTestId('invoice-customer'));
    await fireEvent.press(await screen.findByTestId('pick-customer-new'));
    await fireEvent.changeText(screen.getByTestId('new-customer-name'), 'Meera Joshi');
    await fireEvent.changeText(screen.getByTestId('new-customer-phone'), '9123456789');
    await fireEvent.press(screen.getByTestId('new-customer-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_customer', {
        p_business_id: 'biz-1',
        p_customer_id: null,
        p_name: 'Meera Joshi',
        p_phone: '9123456789',
        p_gstin: null,
        p_address: null,
        p_note: null,
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId('invoice-customer')).toHaveTextContent(/Meera Joshi/),
    );
  });

  it('server errors show translated (DATE_BEFORE_LAST_INVOICE, WALK_IN_MUST_PAY); offline shows the connection message', async () => {
    await renderWithClient(<InvoiceFormScreen />);
    await addText(0, 'Labour', '1', '100');
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'DATE_BEFORE_LAST_INVOICE' } });
    await fireEvent.press(screen.getByTestId('invoice-save'));
    expect(await screen.findByText("The date can't be before your latest invoice.")).toBeTruthy();
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'WALK_IN_MUST_PAY' } });
    await fireEvent.press(screen.getByTestId('invoice-save'));
    expect(await screen.findByText(/A walk-in customer must pay in full/)).toBeTruthy();
    rpc.mockResolvedValueOnce({
      data: null,
      error: { message: 'TypeError: Network request failed' },
    });
    await fireEvent.press(screen.getByTestId('invoice-save'));
    expect(await screen.findByText('Saving an invoice needs an internet connection.')).toBeTruthy();
  });

  it('No UPI ID: a "Set up GST and UPI" link for the owner', async () => {
    setup({ business: BUSINESS() });
    await renderWithClient(<InvoiceFormScreen />);
    await fireEvent.press(await screen.findByTestId('invoice-setup-billing'));
    expect(router.push).toHaveBeenCalledWith('/billing-settings');
  });

  it('No UPI ID: a manager gets a note instead of the link', async () => {
    setup({ business: BUSINESS() });
    (useActiveBusiness as jest.Mock).mockReturnValue(MANAGER);
    await renderWithClient(<InvoiceFormScreen />);
    expect(await screen.findByTestId('invoice-setup-note')).toBeTruthy();
    expect(screen.queryByTestId('invoice-setup-billing')).toBeNull();
  });
  it('a shop without GST but with a UPI ID sees no setup link', async () => {
    setup({ business: BUSINESS({ upi_id: 'shop@oksbi' }) });
    await renderWithClient(<InvoiceFormScreen />);
    expect(await screen.findByTestId('invoice-customer')).toBeTruthy();
    await waitFor(() => expect(from).toHaveBeenCalledWith('businesses'));
    await act(async () => {});
    expect(screen.queryByTestId('invoice-setup-billing')).toBeNull();
  });

  it('Save waits until the billing settings have loaded (GST depends on them)', async () => {
    const base = from.getMockImplementation()!;
    from.mockImplementation((table: string) =>
      table === 'businesses'
        ? fakeQuery(null, { message: 'TypeError: Network request failed' })
        : base(table),
    );
    await renderWithClient(<InvoiceFormScreen />);
    const save = await screen.findByTestId('invoice-save');
    await waitFor(() => expect(save).toBeDisabled());
    await fireEvent.press(save);
    expect(rpc).not.toHaveBeenCalledWith('create_invoice', expect.anything());
  });
});
