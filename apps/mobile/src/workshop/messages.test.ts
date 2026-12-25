import { i18n, initI18n } from '@/i18n';
import { estimateMessage, readyMessage } from './messages';
import { JOB, LINE } from './workshop-test-data';
import type { JobDetail } from './use-workshop';

const job = {
  ...JOB(),
  lines: [
    { ...LINE({ id: 'l1', approval_id: 'a1' }), qty: 1, rate: 600, discount: 0, gst_rate: 0 },
    {
      ...LINE({ id: 'l2', description: 'Brake pads' }),
      qty: 2,
      rate: 1200,
      discount: 100,
      gst_rate: 0,
    },
  ],
  approvals: [],
  photos: [],
} as unknown as JobDetail;
const tax = { chargeGst: false, pricesIncludeGst: true };

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

beforeAll(() => initI18n('en'));

describe('WhatsApp messages', () => {
  it('the estimate lists the lines waiting for OK and their total', () => {
    expect(estimateMessage(i18n.t, job, 'Speed Garage', tax)).toBe(
      'Hello Asha Patil, here is the estimate for your Maruti Swift (MH12AB1234) at Speed Garage:\n' +
        '• Brake pads (2): ₹2,300.00\n' +
        'Total: ₹2,300.00\nPlease reply OK to approve.',
    );
  });

  it('the ready message gives the bill total; a car without make uses its number', () => {
    expect(readyMessage(i18n.t, { ...job, make: null, model: null }, 'Speed Garage', tax)).toBe(
      'Hello Asha Patil, your MH12AB1234 (MH12AB1234) is ready for pickup at Speed Garage. Bill: ₹2,900.00.',
    );
  });
});
