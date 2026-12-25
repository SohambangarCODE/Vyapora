import {
  OPEN_STATUSES,
  isOverdue,
  type ApprovalMethod,
  type DeliveryForm,
  type JobCardForm,
  type JobStatus,
  type PhotoStage,
  type VehicleForm,
} from '@vyapora/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';

const raise = (error: { message: string } | null) => {
  if (error) throw Object.assign(new Error(error.message), error);
};

/** Characters PostgREST filters treat specially; dropped from search text. */
const searchText = (s: string) =>
  s
    .replace(/[%_,()\\.*:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
/** Registration numbers are stored without spaces or dashes: "mh 12" finds MH12…. */
const regSearch = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toUpperCase();

const nullable = (v: string | undefined | null) => (v ?? null) as string;

/** A mutation that refreshes everything the workshop shows; delivery also refreshes billing and stock. */
function useWorkshopMutation<A, R>(fn: (args: A) => Promise<R>, alsoBilling = false) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['workshop'] }),
        ...(alsoBilling
          ? [
              qc.invalidateQueries({ queryKey: ['billing'] }),
              qc.invalidateQueries({ queryKey: ['inventory'] }),
            ]
          : []),
      ]);
    },
  });
}

// ---------------------------------------------------------------- vehicles

export type VehicleFilter = 'active' | 'archived';

export interface Vehicle {
  id: string;
  customer_id: string;
  reg_no: string;
  make: string | null;
  model: string | null;
  fuel: string | null;
  year: number | null;
  last_km: number | null;
  next_service_on: string | null;
  next_service_km: number | null;
  reminded_on: string | null;
  note: string | null;
  active: boolean;
  customer: { name: string; phone: string | null } | null;
}

const VEHICLE_COLUMNS =
  'id, customer_id, reg_no, make, model, fuel, year, last_km, next_service_on, next_service_km, reminded_on, note, active, customer:customers(name, phone)';

/** Make and model, e.g. "Maruti Swift"; empty when neither is known. */
export const carName = (v: { make: string | null; model: string | null }) =>
  [v.make, v.model].filter(Boolean).join(' ');

/** The business's vehicles; search by registration number, make or model. */
export function useVehicles(
  businessId: string | null | undefined,
  search: string,
  filter: VehicleFilter = 'active',
) {
  const s = searchText(search);
  return useQuery({
    queryKey: ['workshop', businessId, 'vehicles', filter, s],
    enabled: !!businessId,
    queryFn: async (): Promise<Vehicle[]> => {
      let q = supabase
        .from('vehicles')
        .select(VEHICLE_COLUMNS)
        .eq('business_id', businessId!)
        .eq('active', filter === 'active');
      if (s) {
        const reg = regSearch(s);
        q = q.or(
          [reg ? `reg_no.ilike.%${reg}%` : null, `make.ilike.%${s}%`, `model.ilike.%${s}%`]
            .filter(Boolean)
            .join(','),
        );
      }
      const { data, error } = await q.order('reg_no').limit(200);
      raise(error);
      return (data ?? []) as unknown as Vehicle[];
    },
  });
}

/** A customer's active vehicles (for the customer's page). */
export function useCustomerVehicles(customerId: string | undefined) {
  return useQuery({
    queryKey: ['workshop', 'customer-vehicles', customerId],
    enabled: !!customerId,
    queryFn: async (): Promise<Vehicle[]> => {
      const { data, error } = await supabase
        .from('vehicles')
        .select(VEHICLE_COLUMNS)
        .eq('customer_id', customerId!)
        .eq('active', true)
        .order('reg_no');
      raise(error);
      return (data ?? []) as unknown as Vehicle[];
    },
  });
}

export interface VehicleJob {
  id: string;
  number: string;
  status: JobStatus;
  created_at: string;
  delivered_at: string | null;
  complaint: string;
  odometer_km: number;
  estimate_total: number;
  invoice_id: string | null;
  rework_number: string | null;
}

/** One vehicle with its job history, newest first. */
export function useVehicle(vehicleId: string | undefined) {
  return useQuery({
    queryKey: ['workshop', 'vehicle', vehicleId],
    enabled: !!vehicleId,
    queryFn: async (): Promise<(Vehicle & { jobs: VehicleJob[] }) | null> => {
      const [v, jobs] = await Promise.all([
        supabase.from('vehicles').select(VEHICLE_COLUMNS).eq('id', vehicleId!).maybeSingle(),
        supabase
          .from('job_board')
          .select(
            'id, number, status, created_at, delivered_at, complaint, odometer_km, estimate_total, invoice_id, rework_number',
          )
          .eq('vehicle_id', vehicleId!)
          .order('created_at', { ascending: false }),
      ]);
      raise(v.error);
      raise(jobs.error);
      if (!v.data) return null;
      return {
        ...(v.data as unknown as Vehicle),
        jobs: ((jobs.data ?? []) as unknown as VehicleJob[]).map((j) => ({
          ...j,
          estimate_total: Number(j.estimate_total ?? 0),
        })),
      };
    },
  });
}

export function useSaveVehicle() {
  return useWorkshopMutation(
    async (a: { businessId: string; vehicleId?: string | null; values: VehicleForm }) => {
      const v = a.values;
      const { data, error } = await supabase.rpc('save_vehicle', {
        p_business_id: a.businessId,
        p_vehicle_id: nullable(a.vehicleId),
        p_customer_id: v.customerId,
        p_reg_no: v.regNo,
        p_make: nullable(v.make),
        p_model: nullable(v.model),
        p_fuel: nullable(v.fuel),
        p_year: (v.year ?? null) as number,
        p_note: nullable(v.note),
      });
      raise(error);
      return data as string;
    },
  );
}

export function useSetVehicleActive() {
  return useWorkshopMutation(async (a: { vehicleId: string; active: boolean }) => {
    const { error } = await supabase.rpc('set_vehicle_active', {
      p_vehicle_id: a.vehicleId,
      p_active: a.active,
    });
    raise(error);
  });
}

// ---------------------------------------------------------------- jobs

export type JobFilter = 'active' | 'ready' | 'closed';

export interface JobRow {
  id: string;
  business_id: string;
  number: string;
  status: JobStatus;
  vehicle_id: string;
  customer_id: string;
  reg_no: string;
  make: string | null;
  model: string | null;
  customer_name: string;
  customer_phone: string | null;
  odometer_km: number;
  fuel_level: number;
  complaint: string;
  condition_note: string | null;
  belongings: string | null;
  promised_at: string | null;
  note: string | null;
  prices_include_gst: boolean;
  rework_of: string | null;
  rework_number: string | null;
  parts_returned: boolean;
  invoice_id: string | null;
  mechanic_names: string[];
  mechanic_ids: string[];
  needs_ok: number;
  estimate_total: number;
  created_at: string;
  started_at: string | null;
  ready_at: string | null;
  delivered_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
}

const toJobRow = (r: Record<string, unknown>): JobRow =>
  ({
    ...r,
    mechanic_names: (r.mechanic_names as string[] | null) ?? [],
    mechanic_ids: (r.mechanic_ids as string[] | null) ?? [],
    needs_ok: Number(r.needs_ok ?? 0),
    estimate_total: Number(r.estimate_total ?? 0),
  }) as JobRow;

const FILTER_STATUSES: Record<JobFilter, JobStatus[]> = {
  active: ['open', 'in_progress', 'ready'],
  ready: ['ready'],
  closed: ['delivered', 'cancelled'],
};

/** The job board: cars in the workshop (or ready, or closed); search by number, reg no, customer or phone. */
export function useJobBoard(
  businessId: string | null | undefined,
  filter: JobFilter,
  search: string,
) {
  const s = searchText(search);
  return useQuery({
    queryKey: ['workshop', businessId, 'board', filter, s],
    enabled: !!businessId,
    queryFn: async (): Promise<JobRow[]> => {
      let q = supabase
        .from('job_board')
        .select('*')
        .eq('business_id', businessId!)
        .in('status', FILTER_STATUSES[filter]);
      if (s) {
        const reg = regSearch(s);
        q = q.or(
          [
            `number.ilike.%${s}%`,
            reg ? `reg_no.ilike.%${reg}%` : null,
            `customer_name.ilike.%${s}%`,
            `customer_phone.ilike.%${s}%`,
          ]
            .filter(Boolean)
            .join(','),
        );
      }
      const { data, error } = await q
        .order(filter === 'closed' ? 'created_at' : 'promised_at', {
          ascending: filter !== 'closed',
          nullsFirst: false,
        })
        .limit(200);
      raise(error);
      return ((data ?? []) as Record<string, unknown>[]).map(toJobRow);
    },
  });
}

export interface JobLine {
  id: string;
  position: number;
  kind: 'part' | 'labour';
  item_id: string | null;
  description: string;
  unit: string | null;
  hsn: string | null;
  qty: number;
  rate: number;
  discount: number;
  gst_rate: number;
  approval_id: string | null;
}

export interface JobApproval {
  id: string;
  method: ApprovalMethod;
  approved_by: string;
  total: number;
  note: string | null;
  approved_at: string;
}

export interface JobPhoto {
  id: string;
  path: string;
  stage: PhotoStage;
  created_at: string;
}

export interface JobEstimate {
  subtotal: number;
  cgst: number;
  sgst: number;
  round_off: number;
  grand_total: number;
  unapproved_total: number;
  lines: number;
  unapproved_lines: number;
}

export interface JobDetail extends JobRow {
  lines: JobLine[];
  approvals: JobApproval[];
  photos: JobPhoto[];
  estimate: JobEstimate;
}

const toNumbers = <T extends Record<string, unknown>>(r: T, keys: (keyof T)[]): T => {
  const out = { ...r };
  for (const k of keys) out[k] = Number(r[k] ?? 0) as T[keyof T];
  return out;
};

/** One job with its lines, the customer's approvals, its photos and the estimate totals. */
export function useJob(jobId: string | undefined) {
  return useQuery({
    queryKey: ['workshop', 'job', jobId],
    enabled: !!jobId,
    queryFn: async (): Promise<JobDetail | null> => {
      const [job, lines, approvals, photos, estimate] = await Promise.all([
        supabase.from('job_board').select('*').eq('id', jobId!).maybeSingle(),
        supabase
          .from('job_card_lines')
          .select(
            'id, position, kind, item_id, description, unit, hsn, qty, rate, discount, gst_rate, approval_id',
          )
          .eq('job_card_id', jobId!)
          .order('position'),
        supabase
          .from('job_card_approvals')
          .select('id, method, approved_by, total, note, approved_at')
          .eq('job_card_id', jobId!)
          .order('approved_at'),
        supabase
          .from('job_photos')
          .select('id, path, stage, created_at')
          .eq('job_card_id', jobId!)
          .is('deleted_at', null)
          .order('created_at'),
        supabase.rpc('job_estimate', { p_job_id: jobId! }),
      ]);
      for (const r of [job, lines, approvals, photos, estimate]) raise(r.error);
      if (!job.data) return null;
      const e = (estimate.data ?? {}) as Record<string, unknown>;
      return {
        ...toJobRow(job.data as Record<string, unknown>),
        lines: ((lines.data ?? []) as unknown as JobLine[]).map((l) =>
          toNumbers(l as unknown as Record<string, unknown>, [
            'qty',
            'rate',
            'discount',
            'gst_rate',
          ]),
        ) as unknown as JobLine[],
        approvals: ((approvals.data ?? []) as unknown as JobApproval[]).map((a) => ({
          ...a,
          total: Number(a.total),
        })),
        photos: (photos.data ?? []) as unknown as JobPhoto[],
        estimate: toNumbers(e, [
          'subtotal',
          'cgst',
          'sgst',
          'round_off',
          'grand_total',
          'unapproved_total',
          'lines',
          'unapproved_lines',
        ]) as unknown as JobEstimate,
      };
    },
  });
}

/** Delivered jobs of a vehicle in the last 365 days: what a new job may be re-work of. */
export function useReworkCandidates(vehicleId: string | undefined) {
  return useQuery({
    queryKey: ['workshop', 'rework', vehicleId],
    enabled: !!vehicleId,
    queryFn: async (): Promise<{ id: string; number: string; delivered_at: string }[]> => {
      const since = new Date(Date.now() - 365 * 24 * 3600 * 1000).toISOString();
      const { data, error } = await supabase
        .from('job_cards')
        .select('id, number, delivered_at')
        .eq('vehicle_id', vehicleId!)
        .eq('status', 'delivered')
        .gte('delivered_at', since)
        .order('delivered_at', { ascending: false })
        .limit(5);
      raise(error);
      return (data ?? []) as { id: string; number: string; delivered_at: string }[];
    },
  });
}

export function useCreateJob() {
  return useWorkshopMutation(
    async (a: { businessId: string; values: JobCardForm; pricesIncludeGst: boolean }) => {
      const v = a.values;
      const { data, error } = await supabase.rpc('create_job_card', {
        p_business_id: a.businessId,
        p_vehicle_id: v.vehicleId,
        p_odometer_km: v.odometerKm,
        p_fuel_level: v.fuelLevel,
        p_complaint: v.complaint,
        p_condition_note: nullable(v.conditionNote),
        p_belongings: nullable(v.belongings),
        p_promised_at: nullable(v.promisedAt),
        p_mechanic_ids: v.mechanicIds,
        p_rework_of: nullable(v.reworkOf),
        p_prices_include_gst: a.pricesIncludeGst,
      });
      raise(error);
      return data as string;
    },
  );
}

export function useUpdateJob() {
  return useWorkshopMutation(
    async (a: {
      jobId: string;
      promisedAt: string | null;
      mechanicIds: string[];
      note: string | null;
      pricesIncludeGst: boolean;
    }) => {
      const { error } = await supabase.rpc('update_job_card', {
        p_job_id: a.jobId,
        p_promised_at: nullable(a.promisedAt),
        p_mechanic_ids: a.mechanicIds,
        p_note: nullable(a.note),
        p_prices_include_gst: a.pricesIncludeGst,
      });
      raise(error);
    },
  );
}

export function useSetJobStatus() {
  return useWorkshopMutation(
    async (a: { jobId: string; status: 'open' | 'in_progress' | 'ready' }) => {
      const { error } = await supabase.rpc('set_job_status', {
        p_job_id: a.jobId,
        p_status: a.status,
      });
      raise(error);
    },
  );
}

export function useCancelJob() {
  return useWorkshopMutation(async (a: { jobId: string; reason: string }) => {
    const { error } = await supabase.rpc('cancel_job_card', {
      p_job_id: a.jobId,
      p_reason: a.reason,
    });
    raise(error);
  });
}

export interface JobLineInput {
  jobId: string;
  lineId?: string | null;
  kind: 'part' | 'labour';
  itemId?: string | null;
  description?: string | null;
  unit?: string | null;
  hsn?: string | null;
  qty: number;
  rate: number;
  discount: number;
  gstRate: number;
}

export function useSaveJobLine() {
  return useWorkshopMutation(async (a: JobLineInput) => {
    const { data, error } = await supabase.rpc('save_job_line', {
      p_job_id: a.jobId,
      p_line_id: nullable(a.lineId),
      p_kind: a.kind,
      p_item_id: nullable(a.itemId),
      p_description: nullable(a.description),
      p_unit: nullable(a.unit),
      p_hsn: nullable(a.hsn),
      p_qty: a.qty,
      p_rate: a.rate,
      p_discount: a.discount,
      p_gst_rate: a.gstRate,
    });
    raise(error);
    return data as string;
  });
}

export function useRemoveJobLine() {
  return useWorkshopMutation(async (a: { lineId: string }) => {
    const { error } = await supabase.rpc('remove_job_line', { p_line_id: a.lineId });
    raise(error);
  });
}

export function useApproveEstimate() {
  return useWorkshopMutation(
    async (a: {
      jobId: string;
      method: ApprovalMethod;
      approvedBy: string;
      note?: string | null;
    }) => {
      const { data, error } = await supabase.rpc('approve_job_estimate', {
        p_job_id: a.jobId,
        p_method: a.method,
        p_approved_by: a.approvedBy,
        p_note: nullable(a.note),
      });
      raise(error);
      return data as string;
    },
  );
}

/** Hands the car back: makes the invoice (stock and payment included) and returns its id. */
export function useDeliverJob() {
  return useWorkshopMutation(async (a: { jobId: string; values: DeliveryForm }) => {
    const v = a.values;
    const { data, error } = await supabase.rpc('deliver_job_card', {
      p_job_id: a.jobId,
      p_payment_mode: v.payment.mode,
      p_payment_amount: (v.payment.mode === 'part' ? (v.payment.amount ?? null) : null) as number,
      p_payment_method: v.payment.method,
      p_parts_returned: v.partsReturned,
      p_next_service_on: nullable(v.nextServiceOn),
      p_next_service_km: (v.nextServiceKm ?? null) as number,
    });
    raise(error);
    return data as string;
  }, true);
}

// ---------------------------------------------------------------- mechanics

export interface MyJob {
  id: string;
  number: string;
  status: JobStatus;
  reg_no: string;
  make: string | null;
  model: string | null;
  complaint: string;
  condition_note: string | null;
  belongings: string | null;
  odometer_km: number;
  fuel_level: number;
  promised_at: string | null;
  note: string | null;
  lines: { description: string; qty: number; unit: string | null; kind: 'part' | 'labour' }[];
  photos: { id: string; path: string; stage: PhotoStage }[];
}

/** Open jobs assigned to me (a mechanic): no prices. */
export function useMyJobs(businessId: string | null | undefined) {
  return useQuery({
    queryKey: ['workshop', businessId, 'mine'],
    enabled: !!businessId,
    queryFn: async (): Promise<MyJob[]> => {
      const { data, error } = await supabase.rpc('my_jobs', { p_business_id: businessId! });
      raise(error);
      return (data ?? []) as unknown as MyJob[];
    },
  });
}

/** Records a photo already uploaded to `job-photos/<path>`. */
export function useAddJobPhoto() {
  return useWorkshopMutation(async (a: { jobId: string; path: string; stage: PhotoStage }) => {
    const { data, error } = await supabase.rpc('add_job_photo', {
      p_job_id: a.jobId,
      p_path: a.path,
      p_stage: a.stage,
    });
    raise(error);
    return data as string;
  });
}

/** Short-lived links to show job photos (the bucket is private). */
export function useJobPhotoUrls(paths: string[]) {
  return useQuery({
    queryKey: ['workshop', 'photo-urls', paths],
    enabled: paths.length > 0,
    staleTime: 30 * 60 * 1000,
    queryFn: async (): Promise<Record<string, string>> => {
      const { data, error } = await supabase.storage
        .from('job-photos')
        .createSignedUrls(paths, 3600);
      raise(error);
      const out: Record<string, string> = {};
      for (const d of data ?? []) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
      return out;
    },
  });
}

// ---------------------------------------------------------------- service reminders

export interface ServiceDue {
  id: string;
  reg_no: string;
  make: string | null;
  model: string | null;
  customer_id: string;
  customer_name: string;
  customer_phone: string | null;
  next_service_on: string;
  next_service_km: number | null;
  last_km: number | null;
  reminded_on: string | null;
}

export function useServiceDue(businessId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ['workshop', businessId, 'service-due'],
    enabled: !!businessId && enabled,
    queryFn: async (): Promise<ServiceDue[]> => {
      const { data, error } = await supabase.rpc('service_due', { p_business_id: businessId! });
      raise(error);
      return (data ?? []) as ServiceDue[];
    },
  });
}

export function useMarkReminded() {
  return useWorkshopMutation(async (a: { vehicleId: string }) => {
    const { error } = await supabase.rpc('mark_vehicle_reminded', { p_vehicle_id: a.vehicleId });
    raise(error);
  });
}

// ---------------------------------------------------------------- home card

export interface WorkshopToday {
  inWorkshop: number;
  ready: number;
  overdue: number;
  needsOk: number;
}

/** Counts for the home card: cars in the workshop, ready for pickup, past their promised time. */
export function useWorkshopToday(businessId: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ['workshop', businessId, 'today'],
    enabled: !!businessId && enabled,
    queryFn: async (): Promise<WorkshopToday> => {
      const { data, error } = await supabase
        .from('job_board')
        .select('status, promised_at, needs_ok')
        .eq('business_id', businessId!)
        .in('status', [...OPEN_STATUSES]);
      raise(error);
      const rows = (data ?? []) as {
        status: JobStatus;
        promised_at: string | null;
        needs_ok: number;
      }[];
      const now = new Date();
      return {
        inWorkshop: rows.length,
        ready: rows.filter((r) => r.status === 'ready').length,
        overdue: rows.filter((r) => isOverdue(r.promised_at, r.status, now)).length,
        needsOk: rows.filter((r) => Number(r.needs_ok) > 0).length,
      };
    },
  });
}
