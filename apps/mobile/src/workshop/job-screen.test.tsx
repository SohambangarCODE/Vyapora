import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { formatMoney } from '@vyapora/payroll';
import { invoiceTotals } from '@vyapora/shared';
import { router } from 'expo-router';
import { BUSINESS } from '@/billing/billing-test-data';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeTables } from '@/test-utils/supabase-mock';
import { downloadInvoice, shareInvoice } from '@/billing/share-invoice';
import { takeJobPhoto, uploadJobPhoto } from './job-photo-file';
import { openWhatsApp } from './whatsapp';
import { JobScreen } from './job-screen';
import { ESTIMATE, JOB, LINE, OWNER } from './workshop-test-data';

jest.mock('@/lib/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn(), storage: { from: jest.fn() } },
}));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => 'uuid-1' }));
jest.mock('./job-photo-file', () => ({ takeJobPhoto: jest.fn(), uploadJobPhoto: jest.fn() }));
jest.mock('./whatsapp', () => ({ openWhatsApp: jest.fn(async () => true) }));
jest.mock('@/billing/share-invoice', () => ({
  shareInvoice: jest.fn(async () => undefined),
  downloadInvoice: jest.fn(async () => 'saved'),
}));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const storageFrom = supabase.storage.from as jest.Mock;

const STAFF_ROWS = [
  {
    id: 's1',
    name: 'Ravi',
    phone: null,
    designation: null,
    active: true,
    user_id: 'u1',
    invites: [],
  },
  {
    id: 's2',
    name: 'Imran',
    phone: null,
    designation: null,
    active: true,
    user_id: null,
    invites: [],
  },
];
const ITEM = {
  id: 'i1',
  name: 'Brake pad set',
  unit: 'set',
  sku: 'BP-1',
  sale_price: 1200,
  gst_rate: 18,
  hsn: '8708',
  active: true,
  stock_qty: 5,
};
const APPROVED = LINE({ id: 'l1', approval_id: 'a1' });
const PENDING = LINE({
  id: 'l2',
  position: 2,
  kind: 'part',
  item_id: 'i1',
  description: 'Brake pad set',
  unit: 'set',
  qty: '2.000',
  rate: '1200.00',
  discount: '100.00',
});

const setup = (
  o: {
    job?: Record<string, unknown>;
    lines?: unknown[];
    business?: Record<string, unknown>;
    photos?: unknown[];
  } = {},
) => {
  fakeTables(from, {
    job_board: JOB(o.job),
    job_card_lines: o.lines ?? [APPROVED, PENDING],
    job_card_approvals: [
      {
        id: 'a1',
        method: 'phone',
        approved_by: 'Asha',
        total: '600.00',
        note: null,
        approved_at: '2026-12-25T05:00:00Z',
      },
    ],
    job_photos: o.photos ?? [],
    businesses: BUSINESS(o.business),
    staff: STAFF_ROWS,
    items: [ITEM],
  });
  rpc.mockImplementation(async (fn: string) =>
    fn === 'job_estimate' ? { data: ESTIMATE(), error: null } : { data: 'ok', error: null },
  );
};

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
  storageFrom.mockReturnValue({
    createSignedUrls: jest.fn(async (paths: string[]) => ({
      data: paths.map((path) => ({ path, signedUrl: `https://files.test/${path}` })),
      error: null,
    })),
  });
});

describe('JobScreen', () => {
  it('shows the fixed check-in record, lines with their OK state, totals and what waits for OK', async () => {
    setup();
    await renderWithClient(<JobScreen jobId="j1" />);
    expect(await screen.findByText('JC-0001')).toBeTruthy();
    expect(screen.getByTestId('job-vehicle')).toHaveTextContent(
      /MH12AB1234.*Maruti Swift.*Asha Patil.*9876543210/,
    );
    const checkIn = screen.getByTestId('job-checkin');
    expect(checkIn).toHaveTextContent(
      /45,200 km.*Fuel ½.*Brake noise.*Scratch on rear bumper.*Umbrella/,
    );
    expect(screen.queryByDisplayValue('Brake noise')).toBeNull();
    expect(await screen.findByTestId('job-line-state-l1')).toHaveTextContent('Approved');
    expect(screen.getByTestId('job-line-state-l2')).toHaveTextContent("Needs customer's OK");
    expect(screen.queryByTestId('job-line-edit-l1')).toBeNull();
    expect(screen.getByTestId('job-line-edit-l2')).toBeTruthy();
    expect(screen.getByTestId('job-line-l2')).toHaveTextContent(
      /Brake pad set₹2,300\.00Part · 2 × ₹1,200\.00 · − ₹100\.00/,
    );
    expect(screen.getByTestId('job-total')).toHaveTextContent('Total ₹2,900.00');
    expect(screen.getByTestId('job-pending')).toHaveTextContent(
      "₹2,300.00 waiting for the customer's OK",
    );
    expect(screen.getByTestId('job-approval-a1')).toHaveTextContent(
      'Asha · On the phone · ₹600.00',
    );
  });

  it('totals with GST equal the invoice math', async () => {
    setup({
      business: { gstin: '27ABCDE1234F1Z5', charge_gst: true },
      job: { prices_include_gst: false },
      lines: [LINE({ rate: '999.99', gst_rate: '18.00', discount: '10.00' })],
    });
    await renderWithClient(<JobScreen jobId="j1" />);
    const expected = invoiceTotals([{ qty: 1, rate: 999.99, discount: 10, gstRate: 18 }], {
      chargeGst: true,
      pricesIncludeGst: false,
    });
    expect(await screen.findByTestId('job-total')).toHaveTextContent(
      `Total ${formatMoney(expected.grandTotal)}`,
    );
  });

  it("records the customer's OK: how, by whom", async () => {
    setup();
    await renderWithClient(<JobScreen jobId="j1" />);
    await fireEvent.press(await screen.findByTestId('job-approve'));
    expect(screen.getByTestId('approval-by')).toHaveDisplayValue('Asha Patil');
    await fireEvent.press(screen.getByTestId('approval-method-whatsapp'));
    await fireEvent.press(screen.getByTestId('approval-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('approve_job_estimate', {
        p_job_id: 'j1',
        p_method: 'whatsapp',
        p_approved_by: 'Asha Patil',
        p_note: null,
      }),
    );
  });

  it('adds labour and a part from stock, edits a waiting line, removes an approved one', async () => {
    setup();
    await renderWithClient(<JobScreen jobId="j1" />);
    await fireEvent.press(await screen.findByTestId('job-add-labour'));
    await fireEvent.changeText(screen.getByTestId('line-rate-0'), '400');
    await fireEvent.press(screen.getByTestId('job-line-save'));
    expect(await screen.findByText('Enter a description (up to 120 letters).')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('save_job_line', expect.anything());
    await fireEvent.changeText(screen.getByTestId('line-desc-0'), 'Wheel alignment');
    await fireEvent.press(screen.getByTestId('job-line-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('save_job_line', {
        p_job_id: 'j1',
        p_line_id: null,
        p_kind: 'labour',
        p_item_id: null,
        p_description: 'Wheel alignment',
        p_unit: null,
        p_hsn: null,
        p_qty: 1,
        p_rate: 400,
        p_discount: 0,
        p_gst_rate: 0,
      }),
    );

    await fireEvent.press(await screen.findByTestId('job-add-part'));
    await fireEvent.press(await screen.findByTestId('pick-item-i1'));
    await fireEvent.changeText(screen.getByTestId('line-qty-0'), '2');
    await fireEvent.press(screen.getByTestId('job-line-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'save_job_line',
        expect.objectContaining({
          p_kind: 'part',
          p_item_id: 'i1',
          p_description: null,
          p_qty: 2,
          p_rate: 1200,
        }),
      ),
    );

    await fireEvent.press(await screen.findByTestId('job-line-edit-l2'));
    await fireEvent.changeText(screen.getByTestId('line-rate-0'), '1100');
    await fireEvent.press(screen.getByTestId('job-line-save'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith(
        'save_job_line',
        expect.objectContaining({
          p_line_id: 'l2',
          p_kind: 'part',
          p_item_id: 'i1',
          p_rate: 1100,
          p_discount: 100,
        }),
      ),
    );

    await fireEvent.press(await screen.findByTestId('job-line-remove-l1'));
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('remove_job_line', { p_line_id: 'l1' }));
  });

  it('moves the status, edits promised time, mechanics and note, and cancels with a reason', async () => {
    setup();
    await renderWithClient(<JobScreen jobId="j1" />);
    await fireEvent.press(await screen.findByTestId('job-status-in_progress'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('set_job_status', {
        p_job_id: 'j1',
        p_status: 'in_progress',
      }),
    );

    await fireEvent.press(screen.getByTestId('job-edit-details'));
    await fireEvent.press(await screen.findByTestId('jobedit-mech-s2'));
    await fireEvent.changeText(screen.getByTestId('jobedit-note'), 'Call before 5');
    await fireEvent.press(screen.getByTestId('jobedit-promise-tomorrow'));
    await fireEvent.press(screen.getByTestId('jobedit-time-12'));
    await fireEvent.press(screen.getByTestId('jobedit-save'));
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(12, 0, 0, 0);
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('update_job_card', {
        p_job_id: 'j1',
        p_promised_at: tomorrow.toISOString(),
        p_mechanic_ids: ['s1', 's2'],
        p_note: 'Call before 5',
        p_prices_include_gst: true,
      }),
    );

    await fireEvent.press(screen.getByTestId('job-cancel'));
    await fireEvent.press(screen.getByTestId('job-cancel-box-confirm'));
    expect(await screen.findByText('Please add a note explaining the change.')).toBeTruthy();
    await fireEvent.changeText(
      screen.getByTestId('job-cancel-box-reason'),
      'Customer took the car',
    );
    await fireEvent.press(screen.getByTestId('job-cancel-box-confirm'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('cancel_job_card', {
        p_job_id: 'j1',
        p_reason: 'Customer took the car',
      }),
    );
  });

  it('a delivered job is read-only and links to its bill', async () => {
    setup({
      job: {
        status: 'delivered',
        invoice_id: 'inv1',
        delivered_at: '2026-12-25T12:00:00Z',
        parts_returned: true,
      },
      lines: [APPROVED],
    });
    await renderWithClient(<JobScreen jobId="j1" />);
    expect(await screen.findByTestId('job-closed')).toHaveTextContent(
      /Delivered.*Old parts returned/,
    );
    expect(screen.queryByTestId('job-add-labour')).toBeNull();
    expect(screen.queryByTestId('job-status-open')).toBeNull();
    expect(screen.queryByTestId('job-cancel')).toBeNull();
    expect(screen.queryByTestId('job-line-remove-l1')).toBeNull();
    await fireEvent.press(screen.getByTestId('job-open-invoice'));
    expect(router.push).toHaveBeenCalledWith('/m/invoices/inv1');
  });

  it('shows photos and adds one taken with the camera', async () => {
    setup({
      photos: [
        { id: 'p1', path: 'biz-1/j1/a.jpg', stage: 'check_in', created_at: '2026-12-25T05:00:00Z' },
      ],
    });
    (takeJobPhoto as jest.Mock).mockResolvedValue('file://photo.jpg');
    (uploadJobPhoto as jest.Mock).mockResolvedValue({ error: null });
    await renderWithClient(<JobScreen jobId="j1" />);
    expect(await screen.findByTestId('job-photo-p1')).toBeTruthy();
    expect(screen.getByTestId('job-photos-count')).toHaveTextContent('1 of 10');
    await fireEvent.press(screen.getByTestId('job-photo-add-work'));
    await waitFor(() =>
      expect(uploadJobPhoto).toHaveBeenCalledWith('biz-1/j1/uuid-1.jpg', 'file://photo.jpg'),
    );
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('add_job_photo', {
        p_job_id: 'j1',
        p_path: 'biz-1/j1/uuid-1.jpg',
        p_stage: 'work',
      }),
    );
  });

  it("can't deliver while lines wait for the customer's OK, and says why", async () => {
    setup();
    await renderWithClient(<JobScreen jobId="j1" />);
    expect(await screen.findByTestId('job-deliver-blocked')).toHaveTextContent(
      "Get the customer's OK for every line before delivery.",
    );
    expect(screen.queryByTestId('job-deliver')).toBeNull();
  });

  it('delivers: payment, old parts, next service in 6 months; then opens the bill', async () => {
    setup({ job: { status: 'ready' }, lines: [APPROVED] });
    rpc.mockImplementation(async (fn: string) =>
      fn === 'job_estimate' ? { data: ESTIMATE(), error: null } : { data: 'inv-9', error: null },
    );
    await renderWithClient(<JobScreen jobId="j1" />);
    await fireEvent.press(await screen.findByTestId('job-deliver'));
    expect(screen.getByTestId('deliver-total')).toHaveTextContent('Bill total ₹600.00');
    const six = new Date();
    six.setMonth(six.getMonth() + 6);
    const sixIso = `${six.getFullYear()}-${String(six.getMonth() + 1).padStart(2, '0')}-${String(six.getDate()).padStart(2, '0')}`;
    expect(screen.getByTestId('deliver-next-on')).toHaveDisplayValue(sixIso);

    await fireEvent.press(screen.getByTestId('deliver-mode-part'));
    await fireEvent.changeText(screen.getByTestId('deliver-amount'), '700');
    await fireEvent.press(screen.getByTestId('deliver-confirm'));
    expect(await screen.findByText('That is more than what is owed.')).toBeTruthy();
    expect(rpc).not.toHaveBeenCalledWith('deliver_job_card', expect.anything());

    await fireEvent.changeText(screen.getByTestId('deliver-amount'), '200');
    await fireEvent.press(screen.getByTestId('deliver-method-upi'));
    await fireEvent.press(screen.getByTestId('deliver-parts-returned'));
    await fireEvent.changeText(screen.getByTestId('deliver-next-km'), '50200');
    await fireEvent.press(screen.getByTestId('deliver-confirm'));
    await waitFor(() =>
      expect(rpc).toHaveBeenCalledWith('deliver_job_card', {
        p_job_id: 'j1',
        p_payment_mode: 'part',
        p_payment_amount: 200,
        p_payment_method: 'upi',
        p_parts_returned: true,
        p_next_service_on: sixIso,
        p_next_service_km: 50200,
      }),
    );
    expect(router.replace).toHaveBeenCalledWith('/m/invoices/inv-9');
  });

  it('opens the bill after delivery even though the job turns delivered at once', async () => {
    setup({ job: { status: 'ready' }, lines: [APPROVED] });
    rpc.mockImplementation(async (fn: string) => {
      if (fn === 'job_estimate') return { data: ESTIMATE(), error: null };
      if (fn === 'deliver_job_card') {
        setup({
          job: { status: 'delivered', invoice_id: 'inv-9', delivered_at: '2026-12-25T12:00:00Z' },
          lines: [APPROVED],
        });
        rpc.mockImplementation(async (f: string) =>
          f === 'job_estimate' ? { data: ESTIMATE(), error: null } : { data: null, error: null },
        );
        return { data: 'inv-9', error: null };
      }
      return { data: 'ok', error: null };
    });
    await renderWithClient(<JobScreen jobId="j1" />);
    await fireEvent.press(await screen.findByTestId('job-deliver'));
    await fireEvent.press(screen.getByTestId('deliver-confirm'));
    expect(await screen.findByTestId('job-closed')).toBeTruthy();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/m/invoices/inv-9'));
  });

  it('sends the estimate and the ready message on WhatsApp, and shares the job card PDF', async () => {
    setup({ job: { status: 'ready' } });
    await renderWithClient(<JobScreen jobId="j1" />);
    await fireEvent.press(await screen.findByTestId('job-send-estimate'));
    expect(openWhatsApp).toHaveBeenCalledWith(
      '9876543210',
      expect.stringContaining('Brake pad set (2): ₹2,300.00'),
    );
    await fireEvent.press(screen.getByTestId('job-send-ready'));
    expect(openWhatsApp).toHaveBeenCalledWith(
      '9876543210',
      expect.stringContaining('is ready for pickup'),
    );
    await fireEvent.press(screen.getByTestId('job-share-pdf'));
    await waitFor(() =>
      expect(shareInvoice).toHaveBeenCalledWith(expect.stringContaining('JC-0001'), 'JC-0001.pdf'),
    );
    await fireEvent.press(screen.getByTestId('job-download-pdf'));
    await waitFor(() => expect(downloadInvoice).toHaveBeenCalled());
  });
});
