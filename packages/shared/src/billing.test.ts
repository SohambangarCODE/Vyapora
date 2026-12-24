import { describe, expect, it } from 'vitest';
import {
  amountInWords,
  billingSettingsSchema,
  financialYear,
  formatInvoiceNo,
  invoiceSchema,
  invoiceTitle,
  invoiceTotals,
  isValidUpiId,
  lineTotals,
  normalizeIndianPhone,
  upiPayLink,
  itemGstSchema,
} from './billing';
import { BILLING_VECTORS } from './billing-vectors';

const headline = (t: ReturnType<typeof invoiceTotals>) => ({
  subtotal: t.subtotal,
  cgst: t.cgst,
  sgst: t.sgst,
  roundOff: t.roundOff,
  grandTotal: t.grandTotal,
});
const paise = (n: number) => Math.round(n * 100);

describe('invoiceTotals', () => {
  it.each(BILLING_VECTORS)('$name', ({ options, lines, expected }) => {
    expect(headline(invoiceTotals(lines, options))).toEqual(expected);
  });

  it('cgst always equals sgst and the summary sums to the totals', () => {
    for (const v of BILLING_VECTORS) {
      const t = invoiceTotals(v.lines, v.options);
      expect(t.cgst).toBe(t.sgst);
      const sum = (k: 'taxable' | 'cgst' | 'sgst') =>
        t.taxSummary.reduce((s, r) => s + paise(r[k]), 0);
      expect(sum('taxable')).toBe(paise(t.subtotal));
      expect(sum('cgst')).toBe(paise(t.cgst));
      expect(sum('sgst')).toBe(paise(t.sgst));
      expect(paise(t.subtotal) + paise(t.cgst) + paise(t.sgst) + paise(t.roundOff)).toBe(
        paise(t.grandTotal),
      );
    }
  });

  it('groups the tax summary by rate, sorted', () => {
    const t = invoiceTotals(
      [
        { qty: 1, rate: 200, discount: 0, gstRate: 18 },
        { qty: 1, rate: 100, discount: 0, gstRate: 5 },
        { qty: 1, rate: 100, discount: 0, gstRate: 18 },
      ],
      { chargeGst: true, pricesIncludeGst: false },
    );
    expect(t.taxSummary.map((r) => [r.rate, r.taxable])).toEqual([
      [5, 100],
      [18, 300],
    ]);
  });

  it('an inclusive line total equals qty × rate − discount exactly', () => {
    const l = lineTotals(
      { qty: 3, rate: 33.33, discount: 0.99, gstRate: 18 },
      { chargeGst: true, pricesIncludeGst: true },
    );
    expect(l.total).toBe(99);
    expect(paise(l.taxable) + paise(l.cgst) + paise(l.sgst)).toBe(9900);
  });
});

describe('numbering and words', () => {
  it('financialYear splits at 1 April', () => {
    expect(financialYear('2027-03-31')).toBe('2026-27');
    expect(financialYear('2027-04-01')).toBe('2027-28');
    expect(financialYear('2099-12-31')).toBe('2099-00');
  });

  it('formatInvoiceNo pads to 4 and never truncates', () => {
    expect(formatInvoiceNo('2026-27', 7)).toBe('INV/2026-27/0007');
    expect(formatInvoiceNo('2026-27', 12345)).toBe('INV/2026-27/12345');
  });

  it('amountInWords uses lakh and crore', () => {
    expect(amountInWords(120000)).toBe('Rupees One Lakh Twenty Thousand Only');
    expect(amountInWords(10000000)).toBe('Rupees One Crore Only');
    expect(amountInWords(101.5)).toBe('Rupees One Hundred One and Fifty Paise Only');
    expect(amountInWords(0)).toBe('Rupees Zero Only');
    expect(amountInWords(1234567.08)).toBe(
      'Rupees Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven and Eight Paise Only',
    );
  });
});

describe('identifiers', () => {
  it('normalizeIndianPhone', () => {
    expect(normalizeIndianPhone('+91 98765-43210')).toBe('9876543210');
    expect(normalizeIndianPhone('98765 43210')).toBe('9876543210');
    expect(normalizeIndianPhone('12345')).toBeNull();
    expect(normalizeIndianPhone('98765abcde')).toBeNull();
  });

  it('isValidUpiId', () => {
    expect(isValidUpiId('shop@okaxis')).toBe(true);
    expect(isValidUpiId('ravi.sons-1_x@ybl')).toBe(true);
    expect(isValidUpiId('a@b@c')).toBe(false);
    expect(isValidUpiId('no-at')).toBe(false);
    expect(isValidUpiId('x y@ok')).toBe(false);
    expect(isValidUpiId('@ok')).toBe(false);
  });

  it('upiPayLink URL-encodes the payee and note', () => {
    expect(
      upiPayLink({
        upiId: 'shop@okaxis',
        payee: 'Ravi & Sons',
        amount: 1180,
        note: 'INV/2026-27/0001',
      }),
    ).toBe(
      'upi://pay?pa=shop%40okaxis&pn=Ravi%20%26%20Sons&am=1180.00&cu=INR&tn=INV%2F2026-27%2F0001',
    );
  });

  it('invoiceTitle', () => {
    expect(invoiceTitle({ chargeGst: true, gstin: '27ABCDE1234F1Z5' })).toBe('tax_invoice');
    expect(invoiceTitle({ chargeGst: false, gstin: '27ABCDE1234F1Z5' })).toBe('bill_of_supply');
    expect(invoiceTitle({ chargeGst: false, gstin: null })).toBe('invoice');
  });
});

describe('schemas', () => {
  const textLine = {
    kind: 'text',
    description: 'Labour',
    qty: '1',
    rate: '100',
    discount: '0',
    gstRate: 18,
  };
  const base = {
    invoiceDate: '2026-12-25',
    pricesIncludeGst: true,
    lines: [textLine],
    payment: { mode: 'full', method: 'cash' },
  };

  it('invoiceSchema accepts a paid walk-in bill', () => {
    expect(invoiceSchema.safeParse(base).success).toBe(true);
  });

  it('a walk-in must pay in full; a customer may pay part or nothing', () => {
    expect(
      invoiceSchema.safeParse({ ...base, payment: { mode: 'none', method: 'cash' } }).success,
    ).toBe(false);
    expect(
      invoiceSchema.safeParse({
        ...base,
        customerId: 'c1',
        payment: { mode: 'none', method: 'cash' },
      }).success,
    ).toBe(true);
    expect(
      invoiceSchema.safeParse({
        ...base,
        customerId: 'c1',
        payment: { mode: 'part', method: 'upi' },
      }).success,
    ).toBe(false);
    expect(
      invoiceSchema.safeParse({
        ...base,
        customerId: 'c1',
        payment: { mode: 'part', amount: '50', method: 'upi' },
      }).success,
    ).toBe(true);
  });

  it('discount cannot exceed qty × rate; rate must be a GST slab; HSN 4–8 digits', () => {
    const withLine = (l: object) =>
      invoiceSchema.safeParse({ ...base, lines: [{ ...textLine, ...l }] }).success;
    expect(withLine({ discount: '100' })).toBe(true);
    expect(withLine({ discount: '100.01' })).toBe(false);
    expect(withLine({ gstRate: 12 })).toBe(false);
    expect(withLine({ gstRate: 0.25 })).toBe(true);
    expect(withLine({ hsn: '8708' })).toBe(true);
    expect(withLine({ hsn: '87a8' })).toBe(false);
  });

  it('an item line needs an item; a text line needs a description', () => {
    const withLine = (l: object) => invoiceSchema.safeParse({ ...base, lines: [l] }).success;
    expect(
      withLine({ kind: 'item', itemId: 'i1', qty: 1, rate: 10, discount: 0, gstRate: 0 }),
    ).toBe(true);
    expect(withLine({ kind: 'item', qty: 1, rate: 10, discount: 0, gstRate: 0 })).toBe(false);
    expect(withLine({ ...textLine, description: ' ' })).toBe(false);
  });

  it('needs 1 to 100 lines', () => {
    expect(invoiceSchema.safeParse({ ...base, lines: [] }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, lines: Array(101).fill(textLine) }).success).toBe(
      false,
    );
    expect(invoiceSchema.safeParse({ ...base, lines: Array(100).fill(textLine) }).success).toBe(
      true,
    );
  });

  it('billingSettingsSchema: Charge GST needs a GSTIN; GSTIN upper-cased; UPI checked', () => {
    const s = { name: 'Ravi Motors', chargeGst: false };
    expect(billingSettingsSchema.safeParse({ ...s, chargeGst: true }).success).toBe(false);
    const ok = billingSettingsSchema.parse({
      ...s,
      chargeGst: true,
      gstin: ' 27abcde1234f1z5 ',
      upiId: 'Shop@OKAXIS',
    });
    expect(ok.gstin).toBe('27ABCDE1234F1Z5');
    expect(ok.upiId).toBe('shop@okaxis');
    expect(billingSettingsSchema.safeParse({ ...s, upiId: 'nope' }).success).toBe(false);
  });
});

describe('itemGstSchema', () => {
  const base = { name: 'Oil', unit: 'l', reorderLevel: '' };
  it('defaults the GST rate to 0 and the HSN to none', () => {
    const parsed = itemGstSchema.parse(base);
    expect(parsed.gstRate).toBe(0);
    expect(parsed.hsn).toBeUndefined();
  });
  it('takes a listed rate and a 4–8 digit HSN; refuses others', () => {
    expect(itemGstSchema.parse({ ...base, gstRate: '18', hsn: ' 8708 ' })).toMatchObject({
      gstRate: 18,
      hsn: '8708',
    });
    expect(itemGstSchema.safeParse({ ...base, gstRate: 12 }).success).toBe(false);
    expect(itemGstSchema.safeParse({ ...base, hsn: '87A' }).success).toBe(false);
  });
});
