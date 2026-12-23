import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { HolidaysScreen } from './holidays-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('@/components/date-field', () => jest.requireActual('@/test-utils/date-field-mock'));

const HOLIDAYS = [{ id: 'h1', on_date: '2026-11-08', name: 'Diwali' }];
let q: ReturnType<typeof fakeQuery>;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  q = fakeQuery(HOLIDAYS);
  (supabase.from as jest.Mock).mockReturnValue(q);
  (useActiveBusiness as jest.Mock).mockReturnValue({ id: 'biz-1', name: 'Glow Salon', role: 'owner', staffId: null });
});

describe('HolidaysScreen', () => {
  it('adds a holiday', async () => {
    await renderWithClient(<HolidaysScreen />);
    await screen.findByText('Diwali');
    await fireEvent.changeText(screen.getByTestId('holiday-date'), '2026-12-25');
    await fireEvent.changeText(screen.getByTestId('holiday-name'), ' Christmas ');
    await fireEvent.press(screen.getByTestId('add-holiday'));
    await waitFor(() => expect(q.insert).toHaveBeenCalledWith({ business_id: 'biz-1', on_date: '2026-12-25', name: 'Christmas' }));
  });

  it('removing asks for confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    await renderWithClient(<HolidaysScreen />);
    await fireEvent.press(await screen.findByTestId('remove-holiday-h1'));
    expect(q.delete).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0]![2]!;
    await buttons.find((b) => b.style === 'destructive')!.onPress!();
    await waitFor(() => expect(q.delete).toHaveBeenCalled());
    expect(q.eq).toHaveBeenCalledWith('id', 'h1');
  });
});
