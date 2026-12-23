import { describe, expect, it } from 'vitest';
import { formatMoney, fromPaise, toPaise } from './index';

describe('money', () => {
  it('formats in Indian style with 2 decimals', () => {
    expect(formatMoney(1234567.5)).toBe('₹12,34,567.50');
    expect(formatMoney(0)).toBe('₹0.00');
  });

  it('converts rupees and paise without float drift', () => {
    expect(toPaise(19.99)).toBe(1999);
    expect(toPaise(0.1 + 0.2)).toBe(30);
    expect(fromPaise(1999)).toBe(19.99);
  });
});
