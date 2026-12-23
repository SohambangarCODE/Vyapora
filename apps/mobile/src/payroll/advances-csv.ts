/** Quote a CSV cell when needed, and stop spreadsheet apps from running a name as a formula. */
function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) || safe !== value ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Outstanding advances as CSV: header, then one row per person with a plain 2-decimal amount. */
export function advancesCsv(
  rows: { name: string; outstanding: number; openCount: number }[],
): string {
  const lines = rows.map(
    (r) => `${cell(r.name)},${(Math.round(r.outstanding * 100) / 100).toFixed(2)},${r.openCount}`,
  );
  return ['Name,Outstanding,Open advances', ...lines].join('\n') + '\n';
}
