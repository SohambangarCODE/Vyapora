import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { i18n, initI18n } from '@/i18n';
import { supabase } from '@/lib/supabase';
import { VerifyCodeScreen } from './verify-code-screen';

jest.mock('@/lib/supabase', () => ({
  supabase: { auth: { verifyOtp: jest.fn(), signInWithOtp: jest.fn() } },
}));
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ email: 'owner@test.dev' }),
  router: { back: jest.fn(), replace: jest.fn() },
}));

const verifyOtp = supabase.auth.verifyOtp as jest.Mock;
const signInWithOtp = supabase.auth.signInWithOtp as jest.Mock;

beforeAll(() => initI18n('en'));
beforeEach(() => {
  jest.useFakeTimers();
  verifyOtp.mockReset();
  signInWithOtp.mockReset().mockResolvedValue({ error: null });
});
afterEach(() => jest.useRealTimers());

describe('VerifyCodeScreen', () => {
  it('shows an inline error for a wrong or expired code and stays on the screen', async () => {
    verifyOtp.mockResolvedValue({ data: {}, error: { code: 'otp_expired', status: 403, message: 'Token has expired or is invalid' } });
    await render(<VerifyCodeScreen />);
    await fireEvent.changeText(screen.getByTestId('code-input'), '123456');
    await fireEvent.press(screen.getByTestId('verify-button'));
    await waitFor(() => expect(screen.getByText(i18n.t('auth.invalidCode'))).toBeTruthy());
    expect(verifyOtp).toHaveBeenCalledWith({ email: 'owner@test.dev', token: '123456', type: 'email' });
    expect(screen.getByTestId('code-input')).toBeTruthy();
  });

  it('says there is no internet instead of "wrong code" when offline', async () => {
    verifyOtp.mockResolvedValue({ data: {}, error: { message: 'Network request failed' } });
    await render(<VerifyCodeScreen />);
    await fireEvent.changeText(screen.getByTestId('code-input'), '123456');
    await fireEvent.press(screen.getByTestId('verify-button'));
    await waitFor(() => expect(screen.getByText(i18n.t('errors.network'))).toBeTruthy());
    expect(screen.queryByText(i18n.t('auth.invalidCode'))).toBeNull();
  });

  it('disables resend for 60 seconds after mount', async () => {
    await render(<VerifyCodeScreen />);
    expect(screen.getByTestId('resend-button')).toBeDisabled();
    await act(async () => jest.advanceTimersByTime(59_000));
    expect(screen.getByTestId('resend-button')).toBeDisabled();
    await act(async () => jest.advanceTimersByTime(1_000));
    expect(screen.getByTestId('resend-button')).toBeEnabled();
  });

  it('resending sends a new code and restarts the 60s wait', async () => {
    await render(<VerifyCodeScreen />);
    await act(async () => jest.advanceTimersByTime(60_000));
    await fireEvent.press(screen.getByTestId('resend-button'));
    await waitFor(() =>
      expect(signInWithOtp).toHaveBeenCalledWith({ email: 'owner@test.dev', options: { shouldCreateUser: true } }),
    );
    expect(screen.getByTestId('resend-button')).toBeDisabled();
  });

  it('does not submit until 6 digits are entered', async () => {
    await render(<VerifyCodeScreen />);
    await fireEvent.changeText(screen.getByTestId('code-input'), '123');
    expect(screen.getByTestId('verify-button')).toBeDisabled();
  });
});
