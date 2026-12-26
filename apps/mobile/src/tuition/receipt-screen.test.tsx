import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { ReceiptScreen } from './receipt-screen';
import { rpcByName } from './tuition-test-data';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/billing/share-invoice', () => ({ shareInvoice: jest.fn(), downloadInvoice: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() } }));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const RECEIPT = (over: Record<string, unknown> = {}) => ({
  id: 'r1', number: 'REC/2026-27/0007', paid_on: '2026-12-05', amount: 3000, method: 'cash', status: 'active',
  student_id: 'st1', student_name: 'Riya Shah', class_label: '10th', guardian_name: 'Meena Shah', guardian_phone: '9876543210',
  biz_name: 'Bright Classes', biz_address: null, biz_phone: null, note: null, cancel_reason: null, ...over,
});
const LINES = [
  { amount: 1500, due: { period: '2026-12-01', enrollment: { batch: { name: 'Maths 10' } } } },
  { amount: 1500, due: { period: '2026-11-01', enrollment: { batch: { name: 'Maths 10' } } } },
];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

describe('ReceiptScreen', () => {
  it('shows the months paid in order and sends the receipt to the parent on WhatsApp', async () => {
    fakeTables(from, { fee_receipts: RECEIPT(), fee_receipt_lines: LINES });
    rpcByName(rpc, {});
    await renderWithClient(<ReceiptScreen receiptId="r1" />);
    expect(await screen.findByTestId('receipt-total')).toHaveTextContent('Total received ₹3,000.00');
    expect(screen.getByText(/Nov 2026 · Maths 10/)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('receipt-whatsapp'));
    await waitFor(() => expect(Linking.openURL).toHaveBeenCalled());
    expect(decodeURIComponent((Linking.openURL as jest.Mock).mock.calls[0][0])).toContain('(receipt REC/2026-27/0007)');
  });

  it('cancels only with a reason', async () => {
    fakeTables(from, { fee_receipts: RECEIPT(), fee_receipt_lines: LINES });
    rpcByName(rpc, {});
    await renderWithClient(<ReceiptScreen receiptId="r1" />);
    await fireEvent.press(await screen.findByTestId('receipt-cancel'));
    await fireEvent.press(screen.getByTestId('receipt-cancel-confirm'));
    expect(await screen.findByText('Write a reason.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('cancel_fee_receipt', expect.anything());
    await fireEvent.changeText(screen.getByTestId('receipt-cancel-reason'), 'Wrong student');
    await fireEvent.press(screen.getByTestId('receipt-cancel-confirm'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('cancel_fee_receipt', { p_receipt_id: 'r1', p_reason: 'Wrong student' }));
    // The earlier "write a reason" error doesn't linger once the cancel went through.
    await waitFor(() => expect(screen.queryByText('Write a reason.')).toBeNull());
  });

  it('marks a cancelled receipt and hides WhatsApp and cancel', async () => {
    fakeTables(from, { fee_receipts: RECEIPT({ status: 'cancelled', cancel_reason: 'Wrong student' }), fee_receipt_lines: LINES });
    rpcByName(rpc, {});
    await renderWithClient(<ReceiptScreen receiptId="r1" />);
    expect(await screen.findByTestId('receipt-cancelled')).toHaveTextContent(/This receipt is cancelled.*Wrong student/);
    expect(screen.queryByTestId('receipt-whatsapp')).toBeNull();
    expect(screen.queryByTestId('receipt-cancel')).toBeNull();
  });
});
