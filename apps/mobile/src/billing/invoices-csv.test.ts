import { invoicesCsv, type InvoiceCsvRow } from './invoices-csv';

const row = (over: Partial<InvoiceCsvRow> = {}): InvoiceCsvRow => ({
  number: 'INV/2026-27/0001',
  invoice_date: '2026-12-20',
  customer_name: 'Asha Patil',
  customer_gstin: null,
  subtotal: 423.73,
  cgst: 38.14,
  sgst: 38.13,
  round_off: 0,
  grand_total: 500,
  paid_amount: 100,
  balance_due: 400,
  status: 'active',
  ...over,
});

describe('invoicesCsv', () => {
  it('has the exact header and one row per invoice; cancelled rows carry 0.00 so column sums stay right', () => {
    const csv = invoicesCsv([
      row(),
      row({ number: 'INV/2026-27/0002', customer_name: null, paid_amount: 500, balance_due: 0 }),
      row({
        number: 'INV/2026-27/0003',
        customer_gstin: '27ABCDE1234F1Z5',
        paid_amount: 0,
        balance_due: 500,
      }),
      row({ number: 'INV/2026-27/0004', status: 'cancelled', round_off: -0.4 }),
    ]);
    expect(csv.split('\n')).toEqual([
      'Number,Date,Customer,Customer GSTIN,Taxable,CGST,SGST,Round off,Total,Paid,Balance,Status',
      'INV/2026-27/0001,2026-12-20,Asha Patil,,423.73,38.14,38.13,0.00,500.00,100.00,400.00,Part paid',
      'INV/2026-27/0002,2026-12-20,Walk-in,,423.73,38.14,38.13,0.00,500.00,500.00,0.00,Paid',
      'INV/2026-27/0003,2026-12-20,Asha Patil,27ABCDE1234F1Z5,423.73,38.14,38.13,0.00,500.00,0.00,500.00,Unpaid',
      'INV/2026-27/0004,2026-12-20,Asha Patil,,0.00,0.00,0.00,0.00,0.00,0.00,0.00,Cancelled',
      '',
    ]);
  });

  it('neutralises formulas and quotes commas', () => {
    const csv = invoicesCsv([
      row({ customer_name: '=HYPERLINK("x")' }),
      row({ customer_name: 'Patil, Asha' }),
    ]);
    const lines = csv.split('\n');
    expect(lines[1]).toContain(`"'=HYPERLINK(""x"")"`);
    expect(lines[2]).toContain('"Patil, Asha"');
  });
});
