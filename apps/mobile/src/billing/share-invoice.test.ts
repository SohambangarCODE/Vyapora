import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';
import { downloadInvoice, invoiceFileName, shareInvoice } from './share-invoice';

jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(async () => ({ uri: 'file:///cache/Print/abc.pdf' })),
}));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }));
const mockMoved: string[] = [];
const created: { name: string; mime: string; bytes: Uint8Array[] }[] = [];
const mockPickDirectory = jest.fn();
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  File: jest.fn().mockImplementation((a: { uri?: string } | string, b?: string) => {
    const uri = typeof a === 'string' ? a : `${a.uri}${b}`;
    return {
      uri,
      exists: false,
      delete: jest.fn(),
      move: jest.fn((target: { uri: string }) => mockMoved.push(target.uri)),
      bytes: jest.fn(async () => new Uint8Array([37, 80, 68, 70])),
    };
  }),
  Directory: { pickDirectoryAsync: (...args: unknown[]) => mockPickDirectory(...args) },
}));

const setOS = (os: 'ios' | 'android') =>
  Object.defineProperty(Platform, 'OS', { value: os, configurable: true });

beforeEach(() => {
  jest.clearAllMocks();
  mockMoved.length = 0;
  created.length = 0;
  mockPickDirectory.mockResolvedValue({
    createFile: (name: string, mime: string) => {
      const file = { name, mime, bytes: [] as Uint8Array[] };
      created.push(file);
      return { write: jest.fn(async (b: Uint8Array) => void file.bytes.push(b)) };
    },
  });
});

describe('shareInvoice', () => {
  it('prints the HTML and opens the share sheet with a PDF', async () => {
    await shareInvoice('<html>bill</html>', 'INV-2026-27-0001.pdf');
    expect(Print.printToFileAsync).toHaveBeenCalledWith({ html: '<html>bill</html>' });
    expect(mockMoved).toEqual(['file:///cache/INV-2026-27-0001.pdf']);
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

describe('downloadInvoice', () => {
  it('Android: saves the PDF into the folder picked (starting at Downloads)', async () => {
    setOS('android');
    await expect(downloadInvoice('<html>bill</html>', 'INV-2026-27-0001.pdf')).resolves.toBe(
      'saved',
    );
    expect(mockPickDirectory).toHaveBeenCalledWith(
      'content://com.android.externalstorage.documents/tree/primary%3ADownload',
    );
    expect(created).toEqual([
      {
        name: 'INV-2026-27-0001.pdf',
        mime: 'application/pdf',
        bytes: [new Uint8Array([37, 80, 68, 70])],
      },
    ]);
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it('Android: closing the folder picker saves nothing', async () => {
    setOS('android');
    mockPickDirectory.mockRejectedValueOnce(new Error('cancelled'));
    await expect(downloadInvoice('<html>bill</html>', 'INV-2026-27-0001.pdf')).resolves.toBe(
      'cancelled',
    );
    expect(created).toEqual([]);
  });

  it('iPhone: opens the share sheet, where "Save to Files" stores the PDF', async () => {
    setOS('ios');
    await expect(downloadInvoice('<html>bill</html>', 'INV-2026-27-0001.pdf')).resolves.toBe(
      'shared',
    );
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      'file:///cache/INV-2026-27-0001.pdf',
      expect.objectContaining({ mimeType: 'application/pdf' }),
    );
    expect(mockPickDirectory).not.toHaveBeenCalled();
  });
});
