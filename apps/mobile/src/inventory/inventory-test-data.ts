/** Rows shaped like Supabase returns them for the inventory screens' tests. */
export const ITEM = (over: Record<string, unknown> = {}) => ({
  id: 'i1',
  business_id: 'biz-1',
  name: 'Engine oil',
  category_id: 'c1',
  unit: 'l',
  sku: 'EO-5W30',
  cost_price: 400,
  sale_price: 450,
  reorder_level: 5,
  stock_qty: 2.5,
  is_low: true,
  active: true,
  item_categories: { name: 'Fluids' },
  ...over,
});

export const OWNER = { id: 'biz-1', name: 'Speed Garage', role: 'owner', staffId: null };
