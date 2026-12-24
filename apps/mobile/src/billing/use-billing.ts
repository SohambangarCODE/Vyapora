import type { BillingSettingsForm, CustomerForm, PaymentMethod } from '@vyapora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};

/** Supabase's default most rows per request. */
const PAGE = 1000;
/** How many of a customer's latest invoices and payments their page shows. */
export const ACTIVITY_LIMIT = 200;

/** A mutation that refreshes everything billing and inventory show (stock moves with invoices). */
export function useBillingMutation<A, R>(fn: (args: A) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['billing'] }),
        qc.invalidateQueries({ queryKey: ['inventory'] }),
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
  return useBillingMutation(async (a: { businessId: string; values: BillingSettingsForm }) => {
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
  });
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

/** Letters, digits and spaces only, so a search can't change the filter it is put into. */
export function cleanSearch(s: string): string {
  return s
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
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

export type InvoiceStatus = 'active' | 'cancelled';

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
