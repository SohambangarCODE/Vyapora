import { toLocalDateString } from '@vyapora/shared';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Sharing from 'expo-sharing';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { INVOICE_ROW, OWNER } from './billing-test-data';
import { periodRange } from './report-period';
import { ReportsScreen } from './reports-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }));
const written: { uri: string; text: string }[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  File: jest.fn().mockImplementation((dir: { uri: string }, name: string) => ({
    uri: `${dir.uri}${name}`,
    exists: false,
    create: jest.fn(),
    write: jest.fn((text: string) => written.push({ uri: `${dir.uri}${name}`, text })),
  })),
}));

const rpc = supabase.rpc as jest.Mock;
const from = supabase.from as jest.Mock;

const REPORT = {
  sales: 12500,
  invoice_count: 14,
  collected: 9800.5,
  cgst: 950.25,
  sgst: 950.25,
  purchases: 4200,
  owed_now: 3100,
  bucket: 'day',
  series: [
    { period: '2026-12-01', sales: 0, collected: 0 },
    { period: '2026-12-02', sales: 2500, collected: 2000 },
  ],
  top_items: [{ item_id: 'i1', name: 'Engine oil', qty: 12, amount: 5400 }],
};

const today = () => toLocalDateString();

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  written.length = 0;
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  rpc.mockResolvedValue({ data: REPORT, error: null });
  from.mockImplementation(() => fakeQuery([]));
});

describe('ReportsScreen', () => {
  it('defaults to This month and shows sales, collected, GST, purchases and owed', async () => {
    await renderWithClient(<ReportsScreen />);
    const r = periodRange('month', today());
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('sales_report', {
        p_business_id: 'biz-1',
        p_from: r.from,
        p_to: r.to,
      }),
    );
    expect(await screen.findByTestId('report-sales')).toHaveTextContent(/₹12,500\.00.*14 invoices/);
    expect(screen.getByTestId('report-collected')).toHaveTextContent(/₹9,800\.50/);
    expect(screen.getByTestId('report-gst')).toHaveTextContent(
      /₹1,900\.50.*CGST ₹950\.25.*SGST ₹950\.25/,
    );
    expect(screen.getByTestId('report-purchases')).toHaveTextContent(/₹4,200\.00/);
    expect(screen.getByTestId('report-owed')).toHaveTextContent(/₹3,100\.00/);
  });

  it('presets Today / Last month call sales_report with the right dates', async () => {
    await renderWithClient(<ReportsScreen />);
    await screen.findByTestId('report-sales');
    await fireEvent.press(screen.getByTestId('report-preset-today'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('sales_report', {
        p_business_id: 'biz-1',
        p_from: today(),
        p_to: today(),
      }),
    );
    await fireEvent.press(screen.getByTestId('report-preset-lastMonth'));
    const r = periodRange('lastMonth', today());
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('sales_report', {
        p_business_id: 'biz-1',
        p_from: r.from,
        p_to: r.to,
      }),
    );
  });

  it('Custom calls sales_report with the chosen dates', async () => {
    await renderWithClient(<ReportsScreen />);
    await screen.findByTestId('report-sales');
    await fireEvent.press(screen.getByTestId('report-preset-custom'));
    await fireEvent.changeText(screen.getByTestId('report-from'), '2026-04-01');
    await fireEvent.changeText(screen.getByTestId('report-to'), '2026-09-30');
    await fireEvent.press(screen.getByTestId('report-apply'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('sales_report', {
        p_business_id: 'biz-1',
        p_from: '2026-04-01',
        p_to: '2026-09-30',
      }),
    );
  });

  it('custom ranges over 366 days are refused in the app', async () => {
    await renderWithClient(<ReportsScreen />);
    await screen.findByTestId('report-sales');
    rpc.mockClear();
    await fireEvent.press(screen.getByTestId('report-preset-custom'));
    await fireEvent.changeText(screen.getByTestId('report-from'), '2025-01-01');
    await fireEvent.changeText(screen.getByTestId('report-to'), '2026-06-30');
    await fireEvent.press(screen.getByTestId('report-apply'));
    expect(await screen.findByText('Pick a period of at most 366 days.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith(
      'sales_report',
      expect.objectContaining({ p_from: '2025-01-01' }),
    );
  });

  it('shows the series and top items', async () => {
    await renderWithClient(<ReportsScreen />);
    expect(await screen.findByTestId('report-series-2026-12-02')).toHaveTextContent(
      /₹2,500\.00.*₹2,000\.00/,
    );
    expect(screen.queryByTestId('report-series-2026-12-01')).toBeNull();
    expect(screen.getByTestId('report-top-i1')).toHaveTextContent(/Engine oil.*12.*₹5,400\.00/);
  });

  it('Export CSV pages through invoices in the period and shares the CSV', async () => {
    const q = fakeQuery([
      INVOICE_ROW(),
      INVOICE_ROW({ number: 'INV/2026-27/0002', customer_name: null }),
    ]);
    from.mockImplementation((t: string) => (t === 'invoices' ? q : fakeQuery([])));
    await renderWithClient(<ReportsScreen />);
    await fireEvent.press(await screen.findByTestId('report-export'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
    const r = periodRange('month', today());
    expect(q.gte).toHaveBeenCalledWith('invoice_date', r.from);
    expect(q.lte).toHaveBeenCalledWith('invoice_date', r.to);
    expect(q.range).toHaveBeenCalledWith(0, 999);
    expect(written[0]!.uri).toBe(`file:///cache/invoices-${r.from}-to-${r.to}.csv`);
    const lines = written[0]!.text.split('\n');
    expect(lines[0]).toBe(
      'Number,Date,Customer,Customer GSTIN,Taxable,CGST,SGST,Round off,Total,Paid,Balance,Status',
    );
    expect(lines[2]).toMatch(/^INV\/2026-27\/0002,2026-12-20,Walk-in,/);
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      written[0]!.uri,
      expect.objectContaining({ mimeType: 'text/csv' }),
    );
  });
});
