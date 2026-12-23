import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router } from 'expo-router';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { SignInScreen } from './sign-in-screen';

jest.mock('@/lib/supabase', () => ({ supabase: { auth: { signInWithOtp: jest.fn() } } }));
jest.mock('./google', () => ({ isGoogleSignInConfigured: () => false, signInWithGoogle: jest.fn() }));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));

const signInWithOtp = supabase.auth.signInWithOtp as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  signInWithOtp.mockReset().mockResolvedValue({ error: null });
  (router.push as jest.Mock).mockReset();
});

describe('SignInScreen', () => {
  it('rejects an invalid email without calling Supabase', async () => {
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByTestId('email-input'), 'not-an-email');
    await fireEvent.press(screen.getByTestId('send-code-button'));
    expect(screen.getByText(i18n.t('auth.invalidEmail'))).toBeTruthy();
    expect(signInWithOtp).not.toHaveBeenCalled();
  });

  it('sends a code to a trimmed, lower-cased email and opens the code screen', async () => {
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByTestId('email-input'), '  Owner@Test.dev ');
    await fireEvent.press(screen.getByTestId('send-code-button'));
    await waitFor(() =>
      expect(signInWithOtp).toHaveBeenCalledWith({ email: 'owner@test.dev', options: { shouldCreateUser: true } }),
    );
    expect(router.push).toHaveBeenCalledWith({ pathname: '/verify', params: { email: 'owner@test.dev' } });
  });

  it('shows a network error when sending fails', async () => {
    signInWithOtp.mockResolvedValue({ error: { message: 'Network request failed' } });
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByTestId('email-input'), 'owner@test.dev');
    await fireEvent.press(screen.getByTestId('send-code-button'));
    await waitFor(() => expect(screen.getByText(i18n.t('errors.network'))).toBeTruthy());
    expect(router.push).not.toHaveBeenCalled();
  });

  it('says the email could not be sent when Supabase fails to send it', async () => {
    signInWithOtp.mockResolvedValue({
      error: { code: 'unexpected_failure', status: 500, message: 'Error sending confirmation email' },
    });
    await render(<SignInScreen />);
    await fireEvent.changeText(screen.getByTestId('email-input'), 'owner@test.dev');
    await fireEvent.press(screen.getByTestId('send-code-button'));
    await waitFor(() => expect(screen.getByText(i18n.t('errors.emailSendFailed'))).toBeTruthy());
    expect(router.push).not.toHaveBeenCalled();
  });
});
