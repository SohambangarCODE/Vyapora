/** Dates, times and readings as the workshop screens show them (Indian order and digit grouping). */

const locale = (language: string) => `${language}-IN`;

/** A calendar date ('2026-12-28', read as a local date) or a timestamp: "28 Dec 2026". */
export function fullDate(value: string, language: string): string {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(Number(value.slice(0, 4)), Number(value.slice(5, 7)) - 1, Number(value.slice(8, 10)))
    : new Date(value);
  return d.toLocaleDateString(locale(language), {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

/** "28 Dec, 5:30 pm". */
export function dateTime(iso: string, language: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString(locale(language), { day: 'numeric', month: 'short' })}, ${d.toLocaleTimeString(
    locale(language),
    { hour: 'numeric', minute: '2-digit' },
  )}`;
}

/** An odometer reading: "45,000" (1,00,000 for a lakh). */
export function km(n: number): string {
  return Math.round(n).toLocaleString('en-IN');
}
