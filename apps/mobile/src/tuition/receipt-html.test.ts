import { i18n, initI18n } from '@/i18n';
import { receiptHtml } from './receipt-html';
import type { ReceiptDetail } from './use-tuition';

const RECEIPT = (over: Partial<ReceiptDetail> = {}): ReceiptDetail => ({
  id: 'r1',
  number: 'REC/2026-27/0007',
  paid_on: '2026-12-05',
  amount: 3000,
  method: 'upi',
  status: 'active',
  student_id: 'st1',
  student_name: 'Riya <b>Shah</b>',
  class_label: '10th',
  guardian_name: 'Meena Shah',
  guardian_phone: '9876543210',
  biz_name: 'Bright Classes',
  biz_address: 'FC Road, Pune',
  biz_phone: '9000000000',
  note: null,
  cancel_reason: null,
  lines: [
    { amount: 1500, period: '2026-11-01', batch_name: 'Maths 10' },
    { amount: 1500, period: '2026-12-01', batch_name: 'Maths 10' },
  ],
  ...over,
});

beforeAll(() => initI18n('en'));

describe('receiptHtml', () => {
  it('lists the months paid with the total, and escapes every value', () => {
    const html = receiptHtml(RECEIPT(), i18n.t);
    expect(html).toContain('REC/2026-27/0007');
    expect(html).toContain('Nov 2026');
    expect(html).toContain('Total received ₹3,000.00');
    expect(html).toContain('Paid by UPI');
    expect(html).toContain('Riya &lt;b&gt;Shah&lt;/b&gt;');
    expect(html).not.toContain('<b>Shah</b>');
  });

  it('marks a cancelled receipt with its reason', () => {
    const html = receiptHtml(RECEIPT({ status: 'cancelled', cancel_reason: 'Wrong student' }), i18n.t);
    expect(html).toContain('class="void"');
    expect(html).toContain('Wrong student');
  });
});
