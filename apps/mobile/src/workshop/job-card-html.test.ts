import { i18n, initI18n } from '@/i18n';
import { jobCardHtml } from './job-card-html';
import { JOB, LINE } from './workshop-test-data';
import type { JobDetail } from './use-workshop';

const detail = (over: Record<string, unknown> = {}): JobDetail =>
  ({
    ...JOB({ mechanic_names: ['Ravi'], estimate_total: 2900, needs_ok: 1 }),
    lines: [
      { ...LINE({ id: 'l1', approval_id: 'a1' }), qty: 1, rate: 600, discount: 0, gst_rate: 0 },
      {
        ...LINE({ id: 'l2', kind: 'part', description: 'Brake pad <set>', unit: 'set' }),
        qty: 2,
        rate: 1200,
        discount: 100,
        gst_rate: 0,
      },
    ],
    approvals: [
      {
        id: 'a1',
        method: 'phone',
        approved_by: 'Asha',
        total: 600,
        note: null,
        approved_at: '2026-12-25T05:00:00Z',
      },
    ],
    photos: [],
    estimate: {
      subtotal: 0,
      cgst: 0,
      sgst: 0,
      round_off: 0,
      grand_total: 0,
      unapproved_total: 0,
      lines: 2,
      unapproved_lines: 1,
    },
    ...over,
  }) as unknown as JobDetail;

const opts = {
  business: {
    name: 'Speed & Co Garage',
    address: 'MG Road, Pune',
    phone: '9800000000',
    gstin: null,
  },
  tax: { chargeGst: false, pricesIncludeGst: true },
};

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

beforeAll(() => initI18n('en'));

describe('jobCardHtml', () => {
  it('prints the check-in record, lines with their OK, totals and the estimate wording, escaped', () => {
    const html = jobCardHtml(detail(), { ...opts, t: i18n.t });
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('Speed &amp; Co Garage');
    expect(html).toContain('Job card');
    expect(html).toContain('JC-0001');
    expect(html).toContain('MH12AB1234');
    expect(html).toContain('Maruti Swift');
    expect(html).toContain('Asha Patil');
    expect(html).toContain('45,200 km');
    expect(html).toContain('Fuel ½');
    expect(html).toContain('Brake noise');
    expect(html).toContain('Scratch on rear bumper');
    expect(html).toContain('Umbrella');
    expect(html).toContain('Brake pad &lt;set&gt;');
    expect(html).not.toContain('<set>');
    expect(html).toContain('Approved by Asha (On the phone)');
    expect(html).toContain('Waiting for approval');
    expect(html).toContain('₹2,900.00');
    expect(html).toContain('These are estimated prices.');
    expect(html).toContain('Customer&#39;s signature');
    expect(html).not.toContain('Old parts returned');
  });

  it('after delivery: no estimate wording, says whether old parts were returned', () => {
    const html = jobCardHtml(
      detail({ status: 'delivered', parts_returned: true, delivered_at: '2026-12-26T10:00:00Z' }),
      {
        ...opts,
        t: i18n.t,
      },
    );
    expect(html).toContain('Old parts returned');
    expect(html).not.toContain('These are estimated prices.');
  });
});
