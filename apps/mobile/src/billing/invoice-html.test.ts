import { formatMoney } from '@vyapora/payroll';
import { amountInWords } from '@vyapora/shared';
import { i18n, initI18n } from '@/i18n';
import { INVOICE_ROW, LINE_ROWS, PAYMENT_ROW } from './billing-test-data';
import { invoiceHtml, invoiceLabels } from './invoice-html';
import { toInvoiceView, type InvoiceView } from './invoice-view';

beforeAll(() => initI18n('en'));

const view = (over: Record<string, unknown> = {}, lines = LINE_ROWS): InvoiceView =>
  toInvoiceView(INVOICE_ROW(over), lines, [PAYMENT_ROW()]);
const html = (v: InvoiceView, upiId: string | null = 'shop@oksbi') =>
  invoiceHtml(v, { upiId, labels: invoiceLabels(i18n.t, v) });

describe('invoiceHtml', () => {
  it('Tax Invoice shows GSTIN, HSN and GST columns and a tax summary by rate', () => {
    const v = view({}, [
      LINE_ROWS[0]!,
      { ...LINE_ROWS[1]!, gst_rate: 5, taxable: 47.62, cgst: 1.19, sgst: 1.19 },
    ]);
    const h = html(v);
    expect(h).toContain('Tax Invoice');
    expect(h).toContain('27ABCDE1234F1Z5');
    expect(h).toContain('HSN/SAC');
    expect(h).toContain('2710');
    expect(h).toContain('CGST');
    expect(h).toMatch(/class="summary"[\s\S]*5%[\s\S]*18%/);
    expect(h).toContain(formatMoney(381.36));
  });

  it('Bill of Supply and plain Invoice omit tax columns', () => {
    const supply = html(view({ charge_gst: false, cgst: 0, sgst: 0 }));
    expect(supply).toContain('Bill of Supply');
    expect(supply).not.toContain('CGST');
    expect(supply).not.toContain('HSN/SAC');
    const plain = html(view({ charge_gst: false, biz_gstin: null, cgst: 0, sgst: 0 }));
    expect(plain).toMatch(/<h2[^>]*>Invoice<\/h2>/);
    expect(plain).not.toContain('GSTIN');
  });

  it('includes the amount in words, paid and balance due', () => {
    const h = html(view());
    expect(h).toContain(amountInWords(500));
    expect(h).toContain(formatMoney(100));
    expect(h).toContain(formatMoney(400));
  });

  it('adds the UPI QR only when a UPI ID is set and balance due > 0', () => {
    expect(html(view())).toContain('<svg');
    expect(html(view())).toContain('shop@oksbi');
    expect(html(view(), null)).not.toContain('<svg');
    expect(html(view({ paid_amount: 500, balance_due: 0 }))).not.toContain('<svg');
  });

  it('a cancelled invoice carries a CANCELLED mark and no QR', () => {
    const h = html(
      view({ status: 'cancelled', cancel_reason: 'Wrong customer', balance_due: 400 }),
    );
    expect(h).toContain('CANCELLED');
    expect(h).toContain('Wrong customer');
    expect(h).not.toContain('<svg');
  });

  it('escapes HTML in customer names, descriptions and the footer', () => {
    const h = html(
      view({ customer_name: '<b>Asha</b>', biz_footer: '<script>x</script>' }, [
        { ...LINE_ROWS[1]!, description: '<i>Labour</i>' },
      ]),
    );
    expect(h).toContain('&lt;b&gt;Asha&lt;/b&gt;');
    expect(h).toContain('&lt;i&gt;Labour&lt;/i&gt;');
    expect(h).not.toContain('<script>');
    expect(h).not.toContain('<b>Asha');
  });
});
