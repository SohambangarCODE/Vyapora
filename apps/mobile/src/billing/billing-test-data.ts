/** Rows shaped like Supabase returns them for the billing screens' tests. */
export const OWNER = { id: 'biz-1', name: 'Speed Garage', role: 'owner', staffId: null };
export const MANAGER = { ...OWNER, role: 'manager' };

export const BUSINESS = (over: Record<string, unknown> = {}) => ({
  name: 'Speed Garage',
  address: 'MG Road, Pune',
  gstin: null,
  charge_gst: false,
  upi_id: null,
  invoice_phone: null,
  invoice_footer: null,
  ...over,
});

export const CUSTOMER = (over: Record<string, unknown> = {}) => ({
  id: 'c1',
  business_id: 'biz-1',
  name: 'Asha Patil',
  phone: '9876543210',
  gstin: null,
  address: null,
  note: null,
  active: true,
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
  due: 170,
  ...over,
});
