/** INV/2026-27/0001 → INV-2026-27-0001.pdf */
export function invoiceFileName(number: string): string {
  return `${number.replace(/[^A-Za-z0-9-]+/g, '-')}.pdf`;
}

/** What Download did: saved to a folder, handed to the share sheet (iPhone), or the user backed out. */
export type DownloadResult = 'saved' | 'shared' | 'cancelled';
