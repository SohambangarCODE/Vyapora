import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { useActiveBusiness } from '@/business/use-active-business';
import { initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { renderWithClient } from '@/test-utils/render';
import { CUSTOMER, OWNER } from './billing-test-data';
import { CustomersScreen } from './customers-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/business/use-active-business', () => ({ useActiveBusiness: jest.fn() }));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
}));

const from = supabase.from as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.clearAllMocks();
  (useActiveBusiness as jest.Mock).mockReturnValue(OWNER);
});

describe('CustomersScreen', () => {
  it('lists customers with what each owes and a header "₹X owed by N customers"', async () => {
    const q = fakeQuery([
      CUSTOMER(),
      CUSTOMER({ id: 'c2', name: 'Ravi Kumar', phone: null, due: 30 }),
      CUSTOMER({ id: 'c3', name: 'Zoya', due: 0 }),
    ]);
    from.mockReturnValue(q);
    await renderWithClient(<CustomersScreen />);
    expect(await screen.findByTestId('customer-row-c1')).toHaveTextContent(/Asha Patil.*₹170\.00/);
    expect(screen.getByTestId('customer-row-c3')).not.toHaveTextContent(/₹/);
    expect(screen.getByTestId('dues-header')).toHaveTextContent('₹200.00 owed by 2 customers');
    expect(from).toHaveBeenCalledWith('customer_dues');
    expect(q.eq).toHaveBeenCalledWith('active', true);
    await fireEvent.press(screen.getByTestId('customer-row-c2'));
    expect(router.push).toHaveBeenCalledWith('/m/customers/c2');
    await fireEvent.press(screen.getByTestId('customers-add'));
    expect(router.push).toHaveBeenCalledWith('/m/customers/new');
  });

  it('search by name or phone; chips All / Owes money / Archived change the query', async () => {
    const q = fakeQuery([]);
    from.mockReturnValue(q);
    await renderWithClient(<CustomersScreen />);
    expect(await screen.findByText('No customers yet.')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('customers-search'), ' asha, (98) ');
    await waitFor(() =>
      expect(q.or).toHaveBeenCalledWith('name.ilike.%asha 98%,phone.ilike.%asha 98%'),
    );
    await fireEvent.press(screen.getByTestId('customers-filter-owes'));
    await waitFor(() => expect(q.gt).toHaveBeenCalledWith('due', 0));
    await fireEvent.press(screen.getByTestId('customers-filter-archived'));
    await waitFor(() => expect(q.eq).toHaveBeenCalledWith('active', false));
  });
});
