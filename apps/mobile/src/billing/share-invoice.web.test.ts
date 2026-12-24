import html2canvas from 'html2canvas';
import { downloadInvoice, invoiceFileName, shareInvoice } from './share-invoice.web';

jest.mock('html2canvas', () => jest.fn());
const mockAddImage = jest.fn();
const mockAddPage = jest.fn();
jest.mock('jspdf', () => ({
  jsPDF: jest.fn().mockImplementation(() => ({
    internal: { pageSize: { getWidth: () => 595, getHeight: () => 842 } },
    addImage: mockAddImage,
    addPage: mockAddPage,
    output: jest.fn(() => new Blob(['%PDF'], { type: 'application/pdf' })),
  })),
}));

/** Just enough of a browser page: the code makes an iframe, canvases and a link, and clicks the link. */
type Fake = Record<string, unknown> & { style: Record<string, string> };
const clicked: { href: string; download: string }[] = [];
let attached: Fake[] = [];

function fakeElement(tag: string): Fake {
  const el: Fake = {
    tag,
    style: {},
    setAttribute: jest.fn(),
    remove: () => (attached = attached.filter((e) => e !== el)),
  };
  if (tag === 'iframe') el.contentDocument = { body: { style: {} } };
  if (tag === 'canvas') {
    el.getContext = () => ({ drawImage: jest.fn() });
    el.toDataURL = () => 'data:image/jpeg;base64,AAAA';
  }
  if (tag === 'a')
    el.click = () => clicked.push({ href: el.href as string, download: el.download as string });
  return el;
}

beforeEach(() => {
  jest.clearAllMocks();
  clicked.length = 0;
  attached = [];
  (globalThis as unknown as { document: unknown }).document = {
    createElement: fakeElement,
    body: {
      appendChild: (el: Fake) => {
        attached.push(el);
        if (el.tag === 'iframe') setTimeout(() => (el.onload as () => void)(), 0);
        return el;
      },
    },
  };
  // A canvas two A4 pages tall, as html2canvas would return for a long invoice.
  (html2canvas as unknown as jest.Mock).mockResolvedValue({ width: 1190, height: 1684 * 2 });
  URL.createObjectURL = jest.fn(() => 'blob:pdf');
  URL.revokeObjectURL = jest.fn();
  Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
});

describe('downloadInvoice (web)', () => {
  it('draws the invoice into an A4 PDF and downloads it under the invoice name', async () => {
    await expect(
      downloadInvoice('<html><body>bill</body></html>', 'INV-2026-27-0001.pdf'),
    ).resolves.toBe('saved');
    expect(html2canvas).toHaveBeenCalledTimes(1);
    expect(mockAddImage).toHaveBeenCalledTimes(2);
    expect(mockAddPage).toHaveBeenCalledTimes(1);
    expect(clicked).toEqual([{ href: 'blob:pdf', download: 'INV-2026-27-0001.pdf' }]);
    expect(attached).toEqual([]);
  });
});

describe('shareInvoice (web)', () => {
  it('uses the browser share sheet when it can share files', async () => {
    const share = jest.fn(async () => undefined);
    Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true });
    Object.defineProperty(navigator, 'share', { value: share, configurable: true });
    await shareInvoice('<html><body>bill</body></html>', 'INV-2026-27-0001.pdf');
    expect(share).toHaveBeenCalledWith(expect.objectContaining({ title: 'INV-2026-27-0001.pdf' }));
    expect(clicked).toEqual([]);
  });

  it('falls back to a download when the browser cannot share files', async () => {
    await shareInvoice('<html><body>bill</body></html>', 'INV-2026-27-0001.pdf');
    expect(clicked).toEqual([{ href: 'blob:pdf', download: 'INV-2026-27-0001.pdf' }]);
  });

  it('names the file after the invoice number', () => {
    expect(invoiceFileName('INV/2026-27/0001')).toBe('INV-2026-27-0001.pdf');
  });
});
