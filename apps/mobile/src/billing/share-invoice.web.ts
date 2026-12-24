import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import type { DownloadResult } from './invoice-file';

export { invoiceFileName, type DownloadResult } from './invoice-file';

/** A4 at 96 dpi, the width the invoice is laid out at before it is drawn. */
const A4_PX = { width: 794, height: 1123 };

/** Lays the invoice out in a hidden A4-wide frame (its styles stay out of the app) and resolves with it. */
function frameFor(html: string): Promise<HTMLIFrameElement> {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    Object.assign(frame.style, {
      position: 'fixed',
      left: '-10000px',
      top: '0',
      width: `${A4_PX.width}px`,
      height: `${A4_PX.height}px`,
      border: '0',
    });
    frame.onload = () => resolve(frame);
    frame.onerror = () => reject(new Error('Could not lay out the invoice'));
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}

/** Draws the invoice HTML into an A4 PDF (one or more pages) in the browser. */
export async function renderPdf(html: string): Promise<Blob> {
  const frame = await frameFor(html);
  try {
    const doc = frame.contentDocument;
    const body = doc?.body;
    if (!doc || !body) throw new Error('Could not lay out the invoice');
    body.style.padding = '48px'; // the page margin @page gives a printed copy
    body.style.background = '#ffffff';
    const canvas = await html2canvas(body, {
      scale: 2,
      backgroundColor: '#ffffff',
      windowWidth: A4_PX.width,
    });
    const pdf = new jsPDF({ unit: 'pt', format: 'a4' });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const slicePx = Math.floor((canvas.width * pageH) / pageW);
    for (let y = 0, page = 0; y < canvas.height; y += slicePx, page++) {
      const slice = document.createElement('canvas');
      slice.width = canvas.width;
      slice.height = Math.min(slicePx, canvas.height - y);
      slice
        .getContext('2d')
        ?.drawImage(canvas, 0, y, slice.width, slice.height, 0, 0, slice.width, slice.height);
      if (page > 0) pdf.addPage();
      pdf.addImage(
        slice.toDataURL('image/jpeg', 0.92),
        'JPEG',
        0,
        0,
        pageW,
        (slice.height * pageW) / slice.width,
      );
    }
    return pdf.output('blob');
  } finally {
    frame.remove();
  }
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Downloads the invoice as a PDF file (the browser saves it to its downloads folder). */
export async function downloadInvoice(html: string, fileName: string): Promise<DownloadResult> {
  saveBlob(await renderPdf(html), fileName);
  return 'saved';
}

/** Shares the PDF with the browser's share sheet where files can be shared (phones); otherwise downloads it. */
export async function shareInvoice(html: string, fileName: string): Promise<void> {
  const blob = await renderPdf(html);
  const file = new File([blob], fileName, { type: 'application/pdf' });
  if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: fileName });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
    }
  }
  saveBlob(blob, fileName);
}
