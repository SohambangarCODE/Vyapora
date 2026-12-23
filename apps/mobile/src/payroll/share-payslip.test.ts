import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { sharePayslip } from './share-payslip';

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

describe('sharePayslip', () => {
  it('sharePayslip prints the HTML and opens the share sheet with a PDF', async () => {
    await sharePayslip('<html>hi</html>', 'payslip-2026-01-ravi.pdf');
    expect(Print.printToFileAsync).toHaveBeenCalledWith({ html: '<html>hi</html>' });
    expect(moved).toEqual(['file:///cache/payslip-2026-01-ravi.pdf']);
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/payslip-2026-01-ravi.pdf', {
      mimeType: 'application/pdf',
      UTI: 'com.adobe.pdf',
      dialogTitle: 'payslip-2026-01-ravi.pdf',
    });
  });
});
