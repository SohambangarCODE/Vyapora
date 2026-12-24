import { formatQty } from '@vyapora/shared';
import { csvCell } from '@/lib/csv';

export interface InventoryCsvRow {
  name: string;
  category: string | null;
  unit: string;
  sku: string | null;
  stock: number;
  reorderLevel: number;
  costPrice: number | null;
  salePrice: number | null;
}

const money = (v: number | null) => (v === null ? '' : (Math.round(v * 100) / 100).toFixed(2));

/** The stock list as CSV: header, then one row per item in the given order. */
export function inventoryCsv(rows: InventoryCsvRow[]): string {
  const lines = rows.map((r) => {
    const value = r.stock > 0 && r.costPrice !== null ? r.stock * r.costPrice : 0;
    return [
      csvCell(r.name),
      csvCell(r.category ?? ''),
      r.unit,
      csvCell(r.sku ?? ''),
      formatQty(r.stock),
      formatQty(r.reorderLevel),
      money(r.costPrice),
      money(r.salePrice),
      money(value),
    ].join(',');
  });
  return (
    ['Name,Category,Unit,SKU,Stock,Reorder level,Cost price,Sale price,Stock value', ...lines].join(
      '\n',
    ) + '\n'
  );
}
