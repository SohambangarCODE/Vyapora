import { formatQty } from '@vyapora/shared';

/** "22 Dec" in the app's language (Indian date order). */
export function shortDate(iso: string, language: string): string {
  return new Date(iso).toLocaleDateString(`${language}-IN`, { day: 'numeric', month: 'short' });
}

/** A movement's quantity with its sign: "+2", "-0.5". */
export function signedQty(n: number): string {
  return n > 0 ? `+${formatQty(n)}` : formatQty(n);
}
