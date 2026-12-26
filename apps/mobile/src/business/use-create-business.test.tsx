import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Pressable, Text } from 'react-native';
import { supabase } from '@/lib/supabase';
import { renderWithClient } from '@/test-utils/render';
import { fakeQuery } from '@/test-utils/supabase-mock';
import { useActiveBusinessStore } from './active-business-store';
import { useActiveBusiness } from './use-active-business';
import { useCreateBusiness } from './use-create-business';

jest.mock('@/lib/supabase', () => ({ supabase: { from: jest.fn(), rpc: jest.fn() } }));
jest.mock('@/auth/session-provider', () => ({ useSession: () => ({ session: { user: { id: 'u1' } } }) }));

const from = supabase.from as jest.Mock;
const rpc = supabase.rpc as jest.Mock;
const member = (id: string, name: string, type: string) => ({ role: 'owner', staff_id: null, business: { id, name, type } });

function Harness() {
  const active = useActiveBusiness();
  const create = useCreateBusiness();
  return (
    <>
      <Text testID="active">{active?.name ?? '-'}</Text>
      <Pressable testID="create" onPress={() => create.mutate({ name: 'Bright Classes', type: 'tuition', requestId: 'r1' } as never)} />
    </>
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  useActiveBusinessStore.setState({ activeBusinessId: null });
});

describe('useCreateBusiness', () => {
  it('opens the new business once it exists, even when the owner already has one', async () => {
    const workshop = member('b1', 'Speed Garage', 'workshop');
    from.mockReturnValue(fakeQuery([workshop]));
    await renderWithClient(<Harness />);
    await waitFor(() => expect(screen.getByTestId('active')).toHaveTextContent('Speed Garage'));
    rpc.mockResolvedValue({ data: 'b2', error: null });
    from.mockReturnValue(fakeQuery([workshop, member('b2', 'Bright Classes', 'tuition')]));
    await fireEvent.press(screen.getByTestId('create'));
    await waitFor(() => expect(screen.getByTestId('active')).toHaveTextContent('Bright Classes'));
    expect(useActiveBusinessStore.getState().activeBusinessId).toBe('b2');
  });
});
