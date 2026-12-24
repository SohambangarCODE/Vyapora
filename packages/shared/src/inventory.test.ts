import { describe, expect, it } from 'vitest';
import {
  canUndo,
  countSchema,
  formatQty,
  isLowStock,
  itemSchema,
  purchaseSchema,
  stockInSchema,
  stockOutSchema,
  stockValue,
  supplierSchema,
} from './inventory';

describe('inventory rules', () => {
  it('formatQty drops float noise and trailing zeros', () => {
    expect(formatQty(0.1 + 0.2)).toBe('0.3');
    expect(formatQty(12.5)).toBe('12.5');
    expect(formatQty(-2)).toBe('-2');
    expect(formatQty(1.2346)).toBe('1.235');
    expect(formatQty(-0)).toBe('0');
  });

  it('isLowStock matches the server rule', () => {
    expect(isLowStock({ stock_qty: 5, reorder_level: 5 })).toBe(true);
    expect(isLowStock({ stock_qty: 6, reorder_level: 5 })).toBe(false);
    expect(isLowStock({ stock_qty: 0, reorder_level: 0 })).toBe(false);
    expect(isLowStock({ stock_qty: -1, reorder_level: 0 })).toBe(true);
  });

  it('stockValue skips archived, negative and cost-less items', () => {
    expect(
      stockValue([
        { stock_qty: 2, cost_price: 10.5, active: true },
        { stock_qty: -1, cost_price: 5, active: true },
        { stock_qty: 3, cost_price: null, active: true },
        { stock_qty: 4, cost_price: 1, active: false },
      ]),
    ).toBe(21);
    expect(stockValue([{ stock_qty: 0.1, cost_price: 0.1, active: true }])).toBe(0.01);
  });

  it('canUndo only for stock_in and out kinds not already undone', () => {
    const none = new Set<string>();
    for (const kind of ['stock_in', 'used', 'sold', 'damaged', 'lost', 'returned_to_supplier']) {
      expect(canUndo({ id: 'm1', kind }, none)).toBe(true);
    }
    for (const kind of ['adjustment', 'reversal', 'purchase']) {
      expect(canUndo({ id: 'm1', kind }, none)).toBe(false);
    }
    expect(canUndo({ id: 'm1', kind: 'used' }, new Set(['m1']))).toBe(false);
  });

  it('stockOutSchema needs a note for damaged and lost', () => {
    expect(stockOutSchema.safeParse({ qty: '1', kind: 'damaged', note: ' ' }).success).toBe(false);
    expect(stockOutSchema.safeParse({ qty: '1', kind: 'lost' }).success).toBe(false);
    expect(stockOutSchema.parse({ qty: '2', kind: 'used', note: '' })).toEqual({
      qty: 2,
      kind: 'used',
    });
  });

  it('quantities: > 0, ≤ 1,000,000, ≤ 3 decimals; money ≤ 2 decimals', () => {
    for (const qty of ['0', '-1', '1000001', '0.0001', '']) {
      expect(stockInSchema.safeParse({ qty }).success).toBe(false);
    }
    expect(stockInSchema.parse({ qty: '0.125', unitCost: '' })).toEqual({ qty: 0.125 });
    expect(stockInSchema.parse({ qty: '1', unitCost: '0' })).toEqual({ qty: 1, unitCost: 0 });
    expect(stockInSchema.safeParse({ qty: '1', unitCost: '1.005' }).success).toBe(false);
    expect(stockInSchema.safeParse({ qty: '1', unitCost: '1000001' }).success).toBe(false);
  });

  it('itemSchema trims, defaults the reorder level to 0 and allows a blank price', () => {
    expect(
      itemSchema.parse({
        name: '  Engine oil ',
        unit: 'l',
        reorderLevel: '',
        costPrice: '',
        sku: ' ',
      }),
    ).toEqual({
      name: 'Engine oil',
      unit: 'l',
      reorderLevel: 0,
    });
    expect(itemSchema.safeParse({ name: '', unit: 'pcs' }).success).toBe(false);
    expect(itemSchema.safeParse({ name: 'x', unit: 'dozen' }).success).toBe(false);
    expect(itemSchema.parse({ name: 'x', unit: 'pcs', openingQty: '12.5' }).openingQty).toBe(12.5);
  });

  it('countSchema allows zero and needs a note', () => {
    expect(countSchema.parse({ counted: '0', note: 'Shelf' })).toEqual({
      counted: 0,
      note: 'Shelf',
    });
    expect(countSchema.safeParse({ counted: '3', note: '' }).success).toBe(false);
    expect(countSchema.safeParse({ counted: '-1', note: 'x' }).success).toBe(false);
  });

  it('supplierSchema upper-cases and checks GSTIN', () => {
    expect(supplierSchema.parse({ name: 'Sharma', gstin: ' 27abcde1234f1z5 ' }).gstin).toBe(
      '27ABCDE1234F1Z5',
    );
    expect(supplierSchema.safeParse({ name: 'Sharma', gstin: '27ABC' }).success).toBe(false);
    expect(supplierSchema.parse({ name: 'Sharma', gstin: '' }).gstin).toBeUndefined();
  });

  it('purchaseSchema needs 1 to 100 lines', () => {
    const line = { itemId: 'i1', qty: '1', unitCost: '0' };
    expect(purchaseSchema.safeParse({ billDate: '2026-12-24', lines: [] }).success).toBe(false);
    expect(
      purchaseSchema.safeParse({
        billDate: '2026-12-24',
        lines: Array.from({ length: 101 }, () => line),
      }).success,
    ).toBe(false);
    expect(purchaseSchema.parse({ billDate: '2026-12-24', lines: [line] }).lines).toEqual([
      { itemId: 'i1', qty: 1, unitCost: 0 },
    ]);
    expect(
      purchaseSchema.safeParse({ billDate: '2026-12-24', lines: [{ ...line, unitCost: '' }] })
        .success,
    ).toBe(false);
  });
});
