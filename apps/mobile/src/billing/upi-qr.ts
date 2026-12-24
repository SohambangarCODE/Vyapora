import makeQr from 'qrcode-generator';

/** A QR code for `text` (a upi://pay link) as an `<svg>` string, error correction M, sized to its content. */
export function upiQrSvg(text: string): string {
  const qr = makeQr(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}
