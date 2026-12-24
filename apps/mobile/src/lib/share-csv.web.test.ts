import { shareCsv } from './share-csv.web';

/** Just enough of a browser page: the code makes a link and clicks it. */
const clicked: { href: string; download: string }[] = [];
let blob: Blob | undefined;

beforeEach(() => {
  clicked.length = 0;
  blob = undefined;
  (globalThis as unknown as { document: unknown }).document = {
    createElement: () => {
      const a: Record<string, unknown> = { remove: jest.fn() };
      a.click = () => clicked.push({ href: a.href as string, download: a.download as string });
      return a;
    },
    body: { appendChild: jest.fn() },
  };
  URL.createObjectURL = jest.fn((b: Blob) => {
    blob = b;
    return 'blob:csv';
  });
  URL.revokeObjectURL = jest.fn();
});

describe('shareCsv (web)', () => {
  it('downloads the CSV under its file name', async () => {
    await shareCsv('stock-2026-12-25.csv', 'Item,Stock\nOil,2', 'Stock');
    expect(clicked).toEqual([{ href: 'blob:csv', download: 'stock-2026-12-25.csv' }]);
    expect(blob?.type).toBe('text/csv;charset=utf-8');
  });

  it('starts the file with a byte-order mark so Excel reads ₹ and Hindi correctly', async () => {
    await shareCsv('a.csv', '₹', 'A');
    const bytes = new Uint8Array(await blob!.arrayBuffer());
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    expect(new TextDecoder().decode(bytes.slice(3))).toBe('₹');
  });
});
