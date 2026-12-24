/** In a browser there is no share sheet for files: download the CSV instead. */
export async function shareCsv(
  fileName: string,
  text: string,
  _dialogTitle: string,
): Promise<void> {
  // The byte-order mark makes Excel read the file as UTF-8, so ₹ and Hindi/Marathi names show correctly.
  const blob = new Blob(['\uFEFF', text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
