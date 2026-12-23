import { formatMoney, type PayLine } from '@vyapora/payroll';
import { i18n, initI18n } from '@/i18n';
import { payslipHtml } from './payslip-html';
import { RUN } from './payroll-test-data';

const slip = RUN.payslips[1]!;
const input = {
  business: { name: 'Glow & Shine Salon', address: 'MG Road, Pune' },
  staffName: 'Ravi <script>alert(1)</script> Kumar',
  designation: 'Helper',
  month: '2026-01-01',
  lines: slip.breakdown.lines as PayLine[],
  days: slip.breakdown.days,
  gross: slip.gross,
  deductions: slip.deductions,
  net: slip.net,
  paidAt: '2026-02-01',
  paidVia: 'upi',
};

beforeAll(() => initI18n('en'));
afterEach(() => i18n.changeLanguage('en'));

describe('payslipHtml', () => {
  it("payslip HTML shows the business, person, month, every line, days and net, and escapes '<script>' in a name", () => {
    const html = payslipHtml(input, i18n.t);
    expect(html).toContain('Glow &amp; Shine Salon');
    expect(html).toContain('MG Road, Pune');
    expect(html).toContain('Ravi &lt;script&gt;alert(1)&lt;/script&gt; Kumar');
    expect(html).not.toContain('<script>');
    expect(html).toContain('January 2026');
    expect(html).toContain(i18n.t('payroll.lines.base'));
    expect(html).toContain(i18n.t('payroll.lines.advance'));
    expect(html).toContain(formatMoney(2000));
    expect(html).toContain(formatMoney(500));
    expect(html).toContain(formatMoney(1500));
    expect(html).toContain(i18n.t('payslip.paidDays'));
    expect(html).toContain(i18n.t('payroll.paidVia.upi'));
  });

  it('payslip HTML uses the current language', async () => {
    await i18n.changeLanguage('hi');
    const html = payslipHtml(input, i18n.t);
    expect(html).toContain(i18n.t('payslip.net'));
    expect(i18n.t('payslip.net')).not.toBe('Net pay');
    expect(html).toContain('<html lang="hi">');
  });
});
