import { periodRange, rangeProblem } from './report-period';

describe('periodRange', () => {
  it('Today, This month and Last month', () => {
    expect(periodRange('today', '2026-12-25')).toEqual({ from: '2026-12-25', to: '2026-12-25' });
    expect(periodRange('month', '2026-12-25')).toEqual({ from: '2026-12-01', to: '2026-12-25' });
    expect(periodRange('lastMonth', '2026-12-25')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(periodRange('lastMonth', '2026-03-10')).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
    });
    expect(periodRange('lastMonth', '2027-01-05')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
  });
});

describe('rangeProblem', () => {
  it('accepts up to 366 days and refuses reversed, longer or malformed ranges', () => {
    expect(rangeProblem('2026-01-01', '2027-01-01')).toBeNull();
    expect(rangeProblem('2026-01-01', '2027-01-02')).toBe('billing.reports.tooLong');
    expect(rangeProblem('2026-12-25', '2026-12-24')).toBe('billing.reports.reversed');
    expect(rangeProblem('2026-12-25', 'x')).toBe('billing.invoices.invalidDate');
  });
});
