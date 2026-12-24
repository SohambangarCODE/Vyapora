/**
 * Worked invoice totals, computed by hand from the Phase 3b spec's tax math. The shared tests check
 * `invoiceTotals` against them and the database tests check `create_invoice` against the same list,
 * so the app's preview always equals the saved invoice. Keep this file free of imports.
 */
export interface BillingVector {
  name: string;
  options: { chargeGst: boolean; pricesIncludeGst: boolean };
  lines: { qty: number; rate: number; discount: number; gstRate: number }[];
  expected: { subtotal: number; cgst: number; sgst: number; roundOff: number; grandTotal: number };
}

export const BILLING_VECTORS: BillingVector[] = [
  {
    name: 'exclusive 18%: 2 × ₹100',
    options: { chargeGst: true, pricesIncludeGst: false },
    lines: [{ qty: 2, rate: 100, discount: 0, gstRate: 18 }],
    expected: { subtotal: 200, cgst: 18, sgst: 18, roundOff: 0, grandTotal: 236 },
  },
  {
    name: 'inclusive 18%: 1 × ₹100',
    options: { chargeGst: true, pricesIncludeGst: true },
    lines: [{ qty: 1, rate: 100, discount: 0, gstRate: 18 }],
    expected: { subtotal: 84.74, cgst: 7.63, sgst: 7.63, roundOff: 0, grandTotal: 100 },
  },
  {
    name: 'inclusive 5% with odd paise: 1 × ₹99.99',
    options: { chargeGst: true, pricesIncludeGst: true },
    lines: [{ qty: 1, rate: 99.99, discount: 0, gstRate: 5 }],
    expected: { subtotal: 95.23, cgst: 2.38, sgst: 2.38, roundOff: 0.01, grandTotal: 100 },
  },
  {
    name: 'exclusive 0.25% and 3% lines',
    options: { chargeGst: true, pricesIncludeGst: false },
    lines: [
      { qty: 1, rate: 10000, discount: 0, gstRate: 0.25 },
      { qty: 2, rate: 500, discount: 0, gstRate: 3 },
    ],
    expected: { subtotal: 11000, cgst: 27.5, sgst: 27.5, roundOff: 0, grandTotal: 11055 },
  },
  {
    name: 'exclusive 18%: 2.345 × ₹33.33 less ₹1.11',
    options: { chargeGst: true, pricesIncludeGst: false },
    lines: [{ qty: 2.345, rate: 33.33, discount: 1.11, gstRate: 18 }],
    expected: { subtotal: 77.05, cgst: 6.93, sgst: 6.93, roundOff: 0.09, grandTotal: 91 },
  },
  {
    name: 'round-off of exactly +0.50 goes up',
    options: { chargeGst: false, pricesIncludeGst: false },
    lines: [{ qty: 1, rate: 100.5, discount: 0, gstRate: 0 }],
    expected: { subtotal: 100.5, cgst: 0, sgst: 0, roundOff: 0.5, grandTotal: 101 },
  },
  {
    name: 'negative round-off',
    options: { chargeGst: false, pricesIncludeGst: false },
    lines: [{ qty: 1, rate: 100.49, discount: 0, gstRate: 0 }],
    expected: { subtotal: 100.49, cgst: 0, sgst: 0, roundOff: -0.49, grandTotal: 100 },
  },
  {
    name: 'GST off ignores the line rate',
    options: { chargeGst: false, pricesIncludeGst: true },
    lines: [{ qty: 1, rate: 50, discount: 0, gstRate: 18 }],
    expected: { subtotal: 50, cgst: 0, sgst: 0, roundOff: 0, grandTotal: 50 },
  },
  {
    name: 'mixed 5% and 18%',
    options: { chargeGst: true, pricesIncludeGst: false },
    lines: [
      { qty: 1, rate: 100, discount: 0, gstRate: 5 },
      { qty: 1, rate: 200, discount: 0, gstRate: 18 },
    ],
    expected: { subtotal: 300, cgst: 20.5, sgst: 20.5, roundOff: 0, grandTotal: 341 },
  },
];
