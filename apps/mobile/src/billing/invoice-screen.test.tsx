import { toLocalDateString } from '@vyapora/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { BUSINESS, INVOICE_ROW, LINE_ROWS, OWNER, PAYMENT_ROW } from './billing-test-data';
import { InvoiceScreen } from './invoice-screen';
import { downloadInvoice, shareInvoice } from './share-invoice';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));
jest.mock('./share-invoice', () => ({
  shareInvoice: jest.fn(async () => undefined),
  downloadInvoice: jest.fn(async () => 'saved'),
  invoiceFileName: (n: string) => `${n.replace(/\//g, '-')}.pdf`,
}));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;

function setup(invoice: unknown = INVOICE_ROW(), payments: unknown[] = [PAYMENT_ROW()]) {
  from.mockImplementation((table: string) => {
    if (table === 'invoices') return fakeQuery(invoice);
    if (table === 'invoice_lines') return fakeQuery(LINE_ROWS);
    if (table === 'payments') return fakeQuery(payments);
    if (table === 'businesses')
      return fakeQuery(
        BUSINESS({ gstin: '27ABCDE1234F1Z5', charge_gst: true, upi_id: 'shop@oksbi' }),
      );
    return fakeQuery([]);
  });
}

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  setup();
  rpc.mockResolvedValue({ data: 'x', error: null });
});

describe('InvoiceScreen', () => {
  it('shows the invoice like the PDF, with payments and a status badge', async () => {
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    expect(await screen.findByText('INV/2026-27/0001')).toBeTruthy();
    expect(screen.getByTestId('invoice-title')).toHaveTextContent('Tax Invoice');
    expect(screen.getByTestId('invoice-badge')).toHaveTextContent('Part paid');
    expect(screen.getByTestId('invoice-bill-to')).toHaveTextContent(/Asha Patil.*9876543210/);
    expect(screen.getByTestId('invoice-line-1')).toHaveTextContent(/Engine oil.*₹450\.00/);
    expect(screen.getByTestId('invoice-line-2')).toHaveTextContent(/Labour/);
    expect(screen.getByTestId('invoice-totals')).toHaveTextContent(
      /₹423\.73.*CGST.*₹38\.14.*SGST.*₹38\.13.*₹500\.00/,
    );
    expect(screen.getByTestId('invoice-balance')).toHaveTextContent('₹400.00');
    expect(screen.getByTestId('payment-p1')).toHaveTextContent(/₹100\.00.*Cash.*Ravi Owner/);
  });

  it('Add payment: amount defaults to the balance, method chips, calls add_payment', async () => {
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    await fireEvent.press(await screen.findByTestId('invoice-add-payment'));
    expect(screen.getByTestId('pay-amount').props.value).toBe('400');
    await fireEvent.press(screen.getByTestId('pay-method-upi'));
    await fireEvent.press(screen.getByTestId('pay-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('add_payment', {
        p_invoice_id: 'inv-1',
        p_amount: 400,
        p_method: 'upi',
        p_paid_on: toLocalDateString(),
        p_note: null,
      }),
    );
  });

  it('a payment above the balance is refused before saving', async () => {
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    await fireEvent.press(await screen.findByTestId('invoice-add-payment'));
    await fireEvent.changeText(screen.getByTestId('pay-amount'), '401');
    await fireEvent.press(screen.getByTestId('pay-save'));
    expect(await screen.findByText('That is more than what is owed.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('Undo on a payment asks for a reason and calls void_payment', async () => {
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    await fireEvent.press(await screen.findByTestId('payment-undo-p1'));
    await fireEvent.press(screen.getByTestId('void-confirm'));
    expect(await screen.findByText('Please add a note explaining the change.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId('void-reason'), 'Wrong amount');
    await fireEvent.press(screen.getByTestId('void-confirm'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('void_payment', {
        p_payment_id: 'p1',
        p_reason: 'Wrong amount',
      }),
    );
  });

  it('a customer invoice with an active payment offers Undo but not Cancel', async () => {
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    expect(await screen.findByTestId('payment-undo-p1')).toBeTruthy();
    expect(screen.queryByTestId('invoice-cancel')).toBeNull();
    expect(screen.getByTestId('invoice-cancel-hint')).toBeTruthy();
  });

  it('walk-in: no Undo on payments; Cancel asks for a reason and calls cancel_invoice', async () => {
    setup(
      INVOICE_ROW({ customer_id: null, customer_name: null, paid_amount: 500, balance_due: 0 }),
      [PAYMENT_ROW({ amount: 500 })],
    );
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    expect(await screen.findByTestId('payment-p1')).toBeTruthy();
    expect(screen.queryByTestId('payment-undo-p1')).toBeNull();
    expect(screen.queryByTestId('invoice-add-payment')).toBeNull();
    await fireEvent.press(screen.getByTestId('invoice-cancel'));
    await fireEvent.changeText(screen.getByTestId('cancel-reason'), 'Customer returned the oil');
    await fireEvent.press(screen.getByTestId('cancel-confirm'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('cancel_invoice', {
        p_invoice_id: 'inv-1',
        p_reason: 'Customer returned the oil',
      }),
    );
  });

  it('a cancelled invoice shows the reason and offers no actions', async () => {
    setup(
      INVOICE_ROW({
        status: 'cancelled',
        cancel_reason: 'Wrong customer',
        paid_amount: 0,
        balance_due: 0,
      }),
      [PAYMENT_ROW({ voided_at: '2026-12-21T10:00:00Z', void_reason: 'Wrong customer' })],
    );
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    expect(await screen.findByTestId('invoice-cancelled')).toHaveTextContent(/Wrong customer/);
    expect(screen.getByTestId('invoice-badge')).toHaveTextContent('Cancelled');
    expect(screen.queryByTestId('invoice-cancel')).toBeNull();
    expect(screen.queryByTestId('invoice-add-payment')).toBeNull();
    expect(screen.queryByTestId('payment-undo-p1')).toBeNull();
    expect(screen.getByTestId('payment-p1')).toHaveTextContent(/Undone/);
  });

  it('Share PDF builds the HTML with the live UPI ID and calls shareInvoice', async () => {
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    await fireEvent.press(await screen.findByTestId('invoice-share'));
    await waitFor(() =>
      expect(shareInvoice).toHaveBeenCalledWith(
        expect.stringContaining('shop@oksbi'),
        'INV-2026-27-0001.pdf',
      ),
    );
    expect((shareInvoice as jest.Mock).mock.calls[0][0]).toContain('<svg');
  });
  it('Share PDF waits until the billing settings (UPI ID) have loaded', async () => {
    const base = from.getMockImplementation()!;
    from.mockImplementation((table: string) =>
      table === 'businesses'
        ? fakeQuery(null, { message: 'TypeError: Network request failed' })
        : base(table),
    );
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    const share = await screen.findByTestId('invoice-share');
    await waitFor(() => expect(share).toBeDisabled());
    await fireEvent.press(share);
    expect(shareInvoice).not.toHaveBeenCalled();
  });
  it('Download PDF saves the invoice as a PDF and says where', async () => {
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    await fireEvent.press(await screen.findByTestId('invoice-download'));
    await waitFor(() =>
      expect(downloadInvoice).toHaveBeenCalledWith(
        expect.stringContaining('shop@oksbi'),
        'INV-2026-27-0001.pdf',
      ),
    );
    expect(await screen.findByTestId('invoice-downloaded')).toHaveTextContent(
      'Saved INV-2026-27-0001.pdf',
    );
  });

  it('Download PDF shows an error when the PDF cannot be made', async () => {
    (downloadInvoice as jest.Mock).mockRejectedValueOnce(new Error('boom'));
    await renderWithClient(<InvoiceScreen invoiceId="inv-1" />);
    await fireEvent.press(await screen.findByTestId('invoice-download'));
    expect(await screen.findByText("Couldn't make the PDF. Please try again.")).toBeTruthy();
  });
});
