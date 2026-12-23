/** Money is handled in integer paise so sums never drift; amounts cross the API in rupees. */
export const toPaise = (rupees: number): number => Math.round(rupees * 100);
export const fromPaise = (paise: number): number => paise / 100;

const INR = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** ₹12,34,567.50 */
export const formatMoney = (rupees: number): string => INR.format(rupees);
