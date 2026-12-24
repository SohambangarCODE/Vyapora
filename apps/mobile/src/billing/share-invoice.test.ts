import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { invoiceFileName, shareInvoice } from './share-invoice';

jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(async () => ({ uri: 'file:///cache/Print/abc.pdf' })),
}));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }));
const moved: string[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  File: jest.fn().mockImplementation((a: { uri?: string } | string, b?: string) => {
    const uri = typeof a === 'string' ? a : `${a.uri}${b}`;
    return {
      uri,
      exists: false,
      delete: jest.fn(),
      move: jest.fn((target: { uri: string }) => moved.push(target.uri)),
    };
  }),
}));

describe('shareInvoice', () => {
  it('prints the HTML and opens the share sheet with a PDF', async () => {
    await shareInvoice('<html>bill</html>', 'INV-2026-27-0001.pdf');
    expect(Print.printToFileAsync).toHaveBeenCalledWith({ html: '<html>bill</html>' });
    expect(moved).toEqual(['file:///cache/INV-2026-27-0001.pdf']);
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/INV-2026-27-0001.pdf', {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'INV-2026-27-0001.pdf',
    });
  });

  it('names the file after the invoice number with / replaced by -', () => {
    expect(invoiceFileName('INV/2026-27/0001')).toBe('INV-2026-27-0001.pdf');
  });
});
