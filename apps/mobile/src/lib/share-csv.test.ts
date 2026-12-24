import * as Sharing from 'expo-sharing';
import { shareCsv } from './share-csv';

jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }));
const mockWritten: { uri: string; text: string }[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  File: jest.fn().mockImplementation((dir: { uri: string }, name: string) => ({
    uri: `${dir.uri}${name}`,
    exists: false,
    delete: jest.fn(),
    create: jest.fn(),
    write: jest.fn((text: string) => mockWritten.push({ uri: `${dir.uri}${name}`, text })),
  })),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockWritten.length = 0;
});

describe('shareCsv', () => {
  it('writes the CSV to the cache and opens the share sheet', async () => {
    await shareCsv('stock-2026-12-25.csv', 'Item,Stock', 'Stock');
    expect(mockWritten).toEqual([
      { uri: 'file:///cache/stock-2026-12-25.csv', text: 'Item,Stock' },
    ]);
    expect(Sharing.shareAsync).toHaveBeenCalledWith('file:///cache/stock-2026-12-25.csv', {
      mimeType: 'text/csv',
      UTI: 'public.comma-separated-values-text',
      dialogTitle: 'Stock',
    });
  });
});
