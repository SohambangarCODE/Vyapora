import { inventoryCsv, type InventoryCsvRow } from './inventory-csv';

const row = (r: Partial<InventoryCsvRow>): InventoryCsvRow => ({
  name: 'Oil',
  category: 'Fluids',
  unit: 'l',
  sku: null,
  stock: 2.5,
  reorderLevel: 5,
  costPrice: 400,
  salePrice: 450,
  ...r,
});

describe('inventoryCsv', () => {
  it('has the exact header and computes stock value per row', () => {
    expect(inventoryCsv([row({})])).toBe(
      'Name,Category,Unit,SKU,Stock,Reorder level,Cost price,Sale price,Stock value\n' +
        'Oil,Fluids,l,,2.5,5,400.00,450.00,1000.00\n',
    );
  });

  it('neutralises formulas and quotes commas', () => {
    expect(inventoryCsv([row({ name: '=SUM(A1)', category: 'A, B' })]).split('\n')[1]).toBe(
      `"'=SUM(A1)","A, B",l,,2.5,5,400.00,450.00,1000.00`,
    );
  });

  it('negative stock gives zero stock value; blank prices stay blank', () => {
    expect(
      inventoryCsv([
        row({ stock: 0.1 + 0.2 - 1, costPrice: null, salePrice: null, category: null }),
      ]).split('\n')[1],
    ).toBe('Oil,,l,,-0.7,5,,,0.00');
  });
});
