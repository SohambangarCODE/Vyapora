import type {
  BillingSettingsForm,
  CustomerForm,
  InvoiceForm,
  PaymentForm,
  PaymentMethod,
} from '@vyapora/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { businessDetailsKey } from '@/attendance/use-business-details';
import { MY_BUSINESSES_KEY } from '@/business/use-create-business';
import { supabase } from '@/lib/supabase';
import type { InvoiceCsvRow } from './invoices-csv';
import { toInvoiceView, type InvoiceStatus, type Row } from './invoice-view';

export { invoiceBadge } from './invoice-view';
export type {
  InvoiceBadge,
  InvoiceLineView,
  InvoiceStatus,
  InvoiceView,
  PaymentView,
} from './invoice-view';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};

/** Supabase's default most rows per request. */
const PAGE = 1000;
/** How many of a customer's latest invoices and payments their page shows. */
export const ACTIVITY_LIMIT = 200;

/** A mutation that refreshes everything billing and inventory show (stock moves with invoices). */
export function useBillingMutation<A, R>(
  fn: (args: A) => Promise<R>,
  alsoRefresh: (args: A) => readonly (readonly unknown[])[] = () => [],
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async (_data, args) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['billing'] }),
        qc.invalidateQueries({ queryKey: ['inventory'] }),
        ...alsoRefresh(args).map((queryKey) => qc.invalidateQueries({ queryKey })),
      ]);
    },
  });
}

// ---------------------------------------------------------------- settings

export interface BillingSettings {
  name: string;
  address: string | null;
  gstin: string | null;
  chargeGst: boolean;
  upiId: string | null;
  invoicePhone: string | null;
  invoiceFooter: string | null;
}

/** The business details printed on invoices, and whether it charges GST. */
export function useBillingSettings(businessId: string | null | undefined) {
  return useQuery({
    queryKey: ['billing', 'settings', businessId],
    enabled: !!businessId,
    queryFn: async (): Promise<BillingSettings> => {
      const { data, error } = await supabase
        .from('businesses')
        .select('name, address, gstin, charge_gst, upi_id, invoice_phone, invoice_footer')
        .eq('id', businessId!)
        .maybeSingle();
      raise(error);
      const r = (data ?? {}) as Partial<{
        name: string;
        address: string | null;
        gstin: string | null;
        charge_gst: boolean;
        upi_id: string | null;
        invoice_phone: string | null;
        invoice_footer: string | null;
      }>;
      return {
        name: r.name ?? '',
        address: r.address ?? null,
        gstin: r.gstin ?? null,
        chargeGst: r.charge_gst === true,
        upiId: r.upi_id ?? null,
        invoicePhone: r.invoice_phone ?? null,
        invoiceFooter: r.invoice_footer ?? null,
      };
    },
  });
}

export function useSaveBillingSettings() {
  return useBillingMutation(
    async (a: { businessId: string; values: BillingSettingsForm }) => {
      const v = a.values;
      const { error } = await supabase.rpc('save_billing_settings', {
        p_business_id: a.businessId,
        p_name: v.name,
        p_address: (v.address ?? null) as string,
        p_gstin: (v.gstin ?? null) as string,
        p_charge_gst: v.chargeGst,
        p_upi_id: (v.upiId ?? null) as string,
        p_invoice_phone: (v.invoicePhone ?? null) as string,
        p_invoice_footer: (v.invoiceFooter ?? null) as string,
      });
      raise(error);
    },
    // The business name and address also show on home, in the switcher and in attendance.
    (a) => [MY_BUSINESSES_KEY, businessDetailsKey(a.businessId)],
  );
}

/** Whether the business already has an invoice in this financial year (then numbering is fixed). */
export function useHasInvoicesInYear(businessId: string | null | undefined, fy: string) {
  return useQuery({
    queryKey: ['billing', 'has-invoices', businessId, fy],
    enabled: !!businessId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('invoices')
        .select('id')
        .eq('business_id', businessId!)
        .eq('fy', fy)
        .limit(1);
      raise(error);
      return (data ?? []).length > 0;
    },
  });
}

export function useSetNextInvoiceNumber() {
  return useBillingMutation(async (a: { businessId: string; next: number }) => {
    const { error } = await supabase.rpc('set_next_invoice_number', {
      p_business_id: a.businessId,
      p_next: a.next,
    });
    raise(error);
  });
}

// ---------------------------------------------------------------- customers

export interface Customer {
  id: string;
  business_id: string;
  name: string;
  phone: string | null;
  gstin: string | null;
  address: string | null;
  note: string | null;
  active: boolean;
  due: number;
}

export type CustomerFilter = 'all' | 'owes' | 'archived';

const CUSTOMER_COLUMNS = 'id, business_id, name, phone, gstin, address, note, active, due';
const toCustomer = (r: Customer): Customer => ({ ...r, due: Number(r.due) });

/**
 * Letters, digits, spaces and the `keep` characters only, so a search can't change the PostgREST
 * filter it is put into (commas, brackets, dots and wildcards are dropped).
 */
export function cleanSearch(s: string, keep = ''): string {
  const extra = keep.replace(/[\\\]^-]/g, '\\$&');
  return s
    .replace(new RegExp(`[^\\p{L}\\p{N}\\s${extra}]`, 'gu'), ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
}

/** Customers with what each owes: active ones, those owing money, or the archived ones; optional search. */
export function useCustomers(
  businessId: string | null | undefined,
  filter: CustomerFilter,
  search = '',
) {
  const term = cleanSearch(search);
  return useQuery({
    queryKey: ['billing', 'customers', businessId, filter, term],
    enabled: !!businessId,
    queryFn: async () => {
      const rows: Customer[] = [];
      for (let start = 0; ; start += PAGE) {
        let q = supabase
          .from('customer_dues')
          .select(CUSTOMER_COLUMNS)
          .eq('business_id', businessId!)
          .eq('active', filter !== 'archived');
        if (filter === 'owes') q = q.gt('due', 0);
        if (term) q = q.or(`name.ilike.%${term}%,phone.ilike.%${term}%`);
        const { data, error } = await q
          .order('name')
          .order('id')
          .range(start, start + PAGE - 1);
        raise(error);
        const page = (data ?? []) as unknown as Customer[];
        rows.push(...page);
        if (page.length < PAGE) break;
      }
      return rows.map(toCustomer);
    },
  });
}

export function useCustomer(customerId: string | undefined) {
  return useQuery({
    queryKey: ['billing', 'customer', customerId],
    enabled: !!customerId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('customer_dues')
        .select(CUSTOMER_COLUMNS)
        .eq('id', customerId!)
        .maybeSingle();
      raise(error);
      return data ? toCustomer(data as unknown as Customer) : null;
    },
  });
}

export function useSaveCustomer() {
  return useBillingMutation(
    async (a: { businessId: string; customerId: string | null; values: CustomerForm }) => {
      const v = a.values;
      const { data, error } = await supabase.rpc('save_customer', {
        p_business_id: a.businessId,
        p_customer_id: a.customerId as string,
        p_name: v.name,
        p_phone: (v.phone ?? null) as string,
        p_gstin: (v.gstin ?? null) as string,
        p_address: (v.address ?? null) as string,
        p_note: (v.note ?? null) as string,
      });
      raise(error);
      return data as string;
    },
  );
}

export function useSetCustomerActive() {
  return useBillingMutation(async (a: { customerId: string; active: boolean }) => {
    const { error } = await supabase.rpc('set_customer_active', {
      p_customer_id: a.customerId,
      p_active: a.active,
    });
    raise(error);
  });
}

export interface CustomerInvoice {
  id: string;
  number: string;
  invoice_date: string;
  grand_total: number;
  balance_due: number;
  status: InvoiceStatus;
}

export interface CustomerPayment {
  id: string;
  invoice_id: string;
  invoice_number: string;
  amount: number;
  method: PaymentMethod;
  paid_on: string;
  voided: boolean;
}

/** A customer's latest invoices and payments, newest first. */
export function useCustomerActivity(customerId: string | undefined) {
  return useQuery({
    queryKey: ['billing', 'customer-activity', customerId],
    enabled: !!customerId,
    queryFn: async () => {
      const [invoices, payments] = await Promise.all([
        supabase
          .from('invoices')
          .select('id, number, invoice_date, grand_total, balance_due, status, created_at')
          .eq('customer_id', customerId!)
          .order('created_at', { ascending: false })
          .limit(ACTIVITY_LIMIT),
        supabase
          .from('payments')
          .select(
            'id, invoice_id, amount, method, paid_on, voided_at, created_at, invoices(number)',
          )
          .eq('customer_id', customerId!)
          .order('created_at', { ascending: false })
          .limit(ACTIVITY_LIMIT),
      ]);
      raise(invoices.error);
      raise(payments.error);
      return {
        invoices: ((invoices.data ?? []) as unknown as CustomerInvoice[]).map((i) => ({
          id: i.id,
          number: i.number,
          invoice_date: i.invoice_date,
          grand_total: Number(i.grand_total),
          balance_due: Number(i.balance_due),
          status: i.status,
        })),
        payments: (
          (payments.data ?? []) as unknown as {
            id: string;
            invoice_id: string;
            amount: number;
            method: PaymentMethod;
            paid_on: string;
            voided_at: string | null;
            invoices: { number: string } | null;
          }[]
        ).map((p): CustomerPayment => ({
          id: p.id,
          invoice_id: p.invoice_id,
          invoice_number: p.invoices?.number ?? '',
          amount: Number(p.amount),
          method: p.method,
          paid_on: p.paid_on,
          voided: p.voided_at !== null,
        })),
      };
    },
  });
}

// ---------------------------------------------------------------- invoices

export type InvoiceFilter = 'all' | 'unpaid' | 'cancelled';
export interface InvoiceSummary {
  id: string;
  number: string;
  invoice_date: string;
  customer_name: string | null;
  grand_total: number;
  paid_amount: number;
  balance_due: number;
  status: InvoiceStatus;
}

export const INVOICE_PAGE = 50;

/**
 * Invoices newest first, 50 at a time (call fetchNextPage for more): all, unpaid (active with a
 * balance) or cancelled; search by number or customer. The history grows without limit, so it is
 * never downloaded whole.
 */
export function useInvoices(
  businessId: string | null | undefined,
  filter: InvoiceFilter,
  search = '',
) {
  const term = cleanSearch(search, '/-');
  return useInfiniteQuery({
    queryKey: ['billing', 'invoices', businessId, filter, term],
    enabled: !!businessId,
    initialPageParam: 0,
    getNextPageParam: (last: InvoiceSummary[], all: InvoiceSummary[][]) =>
      last.length < INVOICE_PAGE ? undefined : all.length * INVOICE_PAGE,
    queryFn: async ({ pageParam }): Promise<InvoiceSummary[]> => {
      let q = supabase
        .from('invoices')
        .select(
          'id, number, invoice_date, customer_name, grand_total, paid_amount, balance_due, status, created_at',
        )
        .eq('business_id', businessId!);
      if (filter === 'unpaid') q = q.eq('status', 'active').gt('balance_due', 0);
      if (filter === 'cancelled') q = q.eq('status', 'cancelled');
      if (term) q = q.or(`number.ilike.%${term}%,customer_name.ilike.%${term}%`);
      const { data, error } = await q
        .order('created_at', { ascending: false })
        .order('id')
        .range(pageParam, pageParam + INVOICE_PAGE - 1);
      raise(error);
      return ((data ?? []) as unknown as InvoiceSummary[]).map((r) => ({
        id: r.id,
        number: r.number,
        invoice_date: r.invoice_date,
        customer_name: r.customer_name,
        grand_total: Number(r.grand_total),
        paid_amount: Number(r.paid_amount),
        balance_due: Number(r.balance_due),
        status: r.status,
      }));
    },
  });
}

/** Save an invoice (number, stock out and the payment taken now, in one transaction); returns its id. */
export function useCreateInvoice() {
  return useBillingMutation(async (a: { businessId: string; values: InvoiceForm }) => {
    const v = a.values;
    const { data, error } = await supabase.rpc('create_invoice', {
      p_business_id: a.businessId,
      p_customer_id: (v.customerId ?? null) as string,
      p_invoice_date: v.invoiceDate,
      p_prices_include_gst: v.pricesIncludeGst,
      p_note: (v.note ?? null) as string,
      p_lines: v.lines.map((l) => ({
        item_id: l.kind === 'item' ? l.itemId : null,
        description: l.kind === 'text' ? l.description : null,
        unit: l.kind === 'text' ? (l.unit ?? null) : null,
        hsn: l.hsn ?? null,
        qty: l.qty,
        rate: l.rate,
        discount: l.discount,
        gst_rate: l.gstRate,
      })),
      p_payment_mode: v.payment.mode,
      p_payment_amount: (v.payment.mode === 'part' ? (v.payment.amount ?? null) : null) as number,
      p_payment_method: v.payment.method,
    });
    raise(error);
    return data as string;
  });
}

// ---------------------------------------------------------------- one invoice

/** One invoice with its lines (in order) and payments (newest first). */
export function useInvoice(invoiceId: string | undefined) {
  return useQuery({
    queryKey: ['billing', 'invoice', invoiceId],
    enabled: !!invoiceId,
    queryFn: async () => {
      const [inv, lines, payments] = await Promise.all([
        supabase.from('invoices').select('*').eq('id', invoiceId!).maybeSingle(),
        supabase
          .from('invoice_lines')
          .select(
            'position, item_id, description, unit, hsn, qty, rate, discount, gst_rate, taxable, cgst, sgst, line_total',
          )
          .eq('invoice_id', invoiceId!)
          .order('position'),
        supabase
          .from('payments')
          .select(
            'id, amount, method, paid_on, note, voided_at, void_reason, created_at, created_by_profile:profiles!payments_created_by_fkey(full_name)',
          )
          .eq('invoice_id', invoiceId!)
          .order('created_at', { ascending: false }),
      ]);
      raise(inv.error);
      raise(lines.error);
      raise(payments.error);
      if (!inv.data) return null;
      return toInvoiceView(
        inv.data as unknown as Row,
        (lines.data ?? []) as unknown as Row[],
        (payments.data ?? []) as unknown as Row[],
      );
    },
  });
}

export function useAddPayment() {
  return useBillingMutation(async (a: { invoiceId: string; values: PaymentForm }) => {
    const v = a.values;
    const { data, error } = await supabase.rpc('add_payment', {
      p_invoice_id: a.invoiceId,
      p_amount: v.amount,
      p_method: v.method,
      p_paid_on: v.paidOn,
      p_note: (v.note ?? null) as string,
    });
    raise(error);
    return data as string;
  });
}

export function useVoidPayment() {
  return useBillingMutation(async (a: { paymentId: string; reason: string }) => {
    const { error } = await supabase.rpc('void_payment', {
      p_payment_id: a.paymentId,
      p_reason: a.reason,
    });
    raise(error);
  });
}

export function useCancelInvoice() {
  return useBillingMutation(async (a: { invoiceId: string; reason: string }) => {
    const { error } = await supabase.rpc('cancel_invoice', {
      p_invoice_id: a.invoiceId,
      p_reason: a.reason,
    });
    raise(error);
  });
}

// ---------------------------------------------------------------- reports

export interface SalesReport {
  sales: number;
  invoice_count: number;
  collected: number;
  cgst: number;
  sgst: number;
  purchases: number;
  owed_now: number;
  bucket: 'day' | 'month';
  series: { period: string; sales: number; collected: number }[];
  top_items: { item_id: string | null; name: string; qty: number; amount: number }[];
}

/** Totals for a period, worked out in the database (sales_report). */
export function useSalesReport(
  businessId: string | null | undefined,
  from: string,
  to: string,
  enabled = true,
) {
  return useQuery({
    queryKey: ['billing', 'report', businessId, from, to],
    enabled: !!businessId && enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('sales_report', {
        p_business_id: businessId!,
        p_from: from,
        p_to: to,
      });
      raise(error);
      const r = data as unknown as SalesReport;
      return {
        ...r,
        series: r.series ?? [],
        top_items: r.top_items ?? [],
      };
    },
  });
}

/** Every invoice dated in the period (cancelled ones too), oldest first, for the CSV export. */
export async function fetchInvoicesForCsv(
  businessId: string,
  from: string,
  to: string,
): Promise<InvoiceCsvRow[]> {
  const rows: InvoiceCsvRow[] = [];
  for (let start = 0; ; start += PAGE) {
    const { data, error } = await supabase
      .from('invoices')
      .select(
        'number, invoice_date, customer_name, customer_gstin, subtotal, cgst, sgst, round_off, grand_total, paid_amount, balance_due, status',
      )
      .eq('business_id', businessId)
      .gte('invoice_date', from)
      .lte('invoice_date', to)
      .order('invoice_date')
      .order('seq')
      .range(start, start + PAGE - 1);
    raise(error);
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    for (const r of page) {
      rows.push({
        number: String(r.number),
        invoice_date: String(r.invoice_date),
        customer_name: (r.customer_name as string | null) ?? null,
        customer_gstin: (r.customer_gstin as string | null) ?? null,
        subtotal: Number(r.subtotal ?? 0),
        cgst: Number(r.cgst ?? 0),
        sgst: Number(r.sgst ?? 0),
        round_off: Number(r.round_off ?? 0),
        grand_total: Number(r.grand_total ?? 0),
        paid_amount: Number(r.paid_amount ?? 0),
        balance_due: Number(r.balance_due ?? 0),
        status: r.status as InvoiceStatus,
      });
    }
    if (page.length < PAGE) break;
  }
  return rows;
}
