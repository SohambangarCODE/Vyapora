import { formatMoney } from '@vyapora/payroll';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import * as Sharing from 'expo-sharing';
import { useActiveBusiness } from '@/business/use-active-business';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeTables } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { AdvancesReportScreen } from './advances-report-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('expo-sharing', () => ({ shareAsync: jest.fn(async () => undefined) }));
const written: { uri: string; text: string }[] = [];
jest.mock('expo-file-system', () => ({
  Paths: { cache: { uri: 'file:///cache/' } },
  File: jest.fn().mockImplementation((dir: { uri: string }, name: string) => ({
    uri: `${dir.uri}${name}`,
    exists: false,
    create: jest.fn(),
    write: jest.fn((text: string) => written.push({ uri: `${dir.uri}${name}`, text })),
  })),
}));

const rpc = supabase.rpc as jest.Mock;
const MODULES = [{ module_key: 'staff' }, { module_key: 'attendance' }, { module_key: 'payroll' }];

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  written.length = 0;
  (useActiveBusiness as jest.Mock).mockReturnValue({
    id: 'biz-1',
    name: 'Glow Salon',
    role: 'owner',
    staffId: null,
  });
  fakeTables(supabase.from as jest.Mock, {
    business_modules: MODULES,
    staff: [
      { id: 's1', name: 'Asha Patil' },
      { id: 's2', name: 'Ravi Kumar' },
      { id: 's3', name: 'Nikhil' },
    ],
  });
  rpc.mockImplementation(async (fn: string) =>
    fn === 'staff_advance_balances'
      ? {
          data: [
            { staff_id: 's2', outstanding: 500, open_count: 1 },
            { staff_id: 's1', outstanding: 2500, open_count: 2 },
            { staff_id: 's3', outstanding: 0, open_count: 0 },
          ],
          error: null,
        }
      : { data: null, error: null },
  );
});

describe('AdvancesReportScreen', () => {
  it('the report lists balances largest first with the total', async () => {
    await renderWithClient(<AdvancesReportScreen />);
    await screen.findByTestId('report-s1');
    const order = screen.getAllByTestId(/^report-s/).map((n) => n.props.testID);
    expect(order).toEqual(['report-s1', 'report-s2']);
    expect(screen.getByTestId('report-s1')).toHaveTextContent(formatMoney(2500), { exact: false });
    expect(screen.getByTestId('report-s1')).toHaveTextContent(
      i18n.t('advances.openCount', { count: 2 }),
      { exact: false },
    );
    expect(screen.getByTestId('report-total')).toHaveTextContent(formatMoney(3000), {
      exact: false,
    });
  });

  it('export writes the file and opens the share sheet', async () => {
    await renderWithClient(<AdvancesReportScreen />);
    await fireEvent.press(await screen.findByTestId('export-csv'));
    await waitFor(() => expect(Sharing.shareAsync).toHaveBeenCalled());
    expect(written).toHaveLength(1);
    expect(written[0]!.uri).toMatch(/^file:\/\/\/cache\/advances-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(written[0]!.text).toBe(
      'Name,Outstanding,Open advances\nAsha Patil,2500.00,2\nRavi Kumar,500.00,1\n',
    );
    expect(Sharing.shareAsync).toHaveBeenCalledWith(
      written[0]!.uri,
      expect.objectContaining({ mimeType: 'text/csv' }),
    );
  });

  it('shows an empty message when nobody owes anything', async () => {
    rpc.mockResolvedValue({ data: [], error: null });
    await renderWithClient(<AdvancesReportScreen />);
    expect(await screen.findByText(i18n.t('advances.reportEmpty'))).toBeTruthy();
    expect(screen.queryByTestId('export-csv')).toBeNull();
  });
});
