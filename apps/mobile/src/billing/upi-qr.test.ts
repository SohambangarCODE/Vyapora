import { upiQrSvg } from './upi-qr';

describe('upiQrSvg', () => {
  it('returns an svg for a upi link', () => {
    expect(upiQrSvg('upi://pay?pa=a%40b')).toMatch(/^<svg[\s\S]*<\/svg>\s*$/);
  });
  it('a longer link gives a bigger code', () => {
    const short = upiQrSvg('upi://pay?pa=a%40b');
    const long = upiQrSvg(`upi://pay?pa=a%40b&pn=${'x'.repeat(120)}&am=100.00&cu=INR`);
    const size = (s: string) => Number(/viewBox="0 0 (\d+)/.exec(s)?.[1]);
    expect(size(long)).toBeGreaterThan(size(short));
  });
});
