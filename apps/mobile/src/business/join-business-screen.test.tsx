import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { useActiveBusinessStore } from './active-business-store';
import { JoinBusinessScreen } from './join-business-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { rpc: jest.fn() } }));
jest.mock('expo-router', () => ({ router: { replace: jest.fn(), back: jest.fn(), canGoBack: () => false } }));

const rpc = supabase.rpc as jest.Mock;

const renderScreen = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { mutations: { retry: 0, gcTime: Infinity } } })}>
      <JoinBusinessScreen />
    </QueryClientProvider>,
  );

const submit = async (code: string) => {
  await fireEvent.changeText(screen.getByTestId('invite-code-input'), code);
  await fireEvent.press(screen.getByTestId('join-button'));
};

beforeAll(() => initI18n('en'));
beforeEach(() => {
  rpc.mockReset();
  (router.replace as jest.Mock).mockReset();
});

describe('JoinBusinessScreen', () => {
  it('sends the normalised code', async () => {
    rpc.mockResolvedValue({ data: 'biz-1', error: null });
    await renderScreen();
    await submit(' k7p2 qx ');
    await waitFor(() => expect(rpc).toHaveBeenCalledWith('accept_invite', { p_code: 'K7P2QX' }));
  });

  it('an unknown code shows the invalid-code message and stays', async () => {
    rpc.mockResolvedValue({ data: null, error: null });
    await renderScreen();
    await submit('K7P2QX');
    expect(await screen.findByText(i18n.t('join.invalidCode'))).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('a malformed code is refused without asking the server', async () => {
    await renderScreen();
    await submit('K7P2Q0');
    expect(await screen.findByText(i18n.t('join.invalidCode'))).toBeTruthy();
    expect(rpc).not.toHaveBeenCalled();
  });

  it('too many attempts shows the throttle message', async () => {
    rpc.mockResolvedValue({ data: null, error: { message: 'INVITE_TOO_MANY_ATTEMPTS' } });
    await renderScreen();
    await submit('K7P2QX');
    expect(await screen.findByText(i18n.t('errors.inviteTooManyAttempts'))).toBeTruthy();
  });

  it('joining sets the active business and goes home', async () => {
    rpc.mockResolvedValue({ data: 'biz-9', error: null });
    await renderScreen();
    await submit('K7P2QX');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/'));
    expect(useActiveBusinessStore.getState().activeBusinessId).toBe('biz-9');
  });
});
