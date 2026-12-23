import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { i18n, initI18n } from '@/i18n';
import { OnboardingStartScreen } from './onboarding-start-screen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: { signOut: jest.fn() } } }));

beforeAll(() => initI18n('en'));

describe('OnboardingStartScreen', () => {
  it('offers both creating a business and joining with a code', async () => {
    await render(<OnboardingStartScreen />);
    await fireEvent.press(screen.getByText(i18n.t('start.create')));
    expect(router.push).toHaveBeenCalledWith('/create-business');
    await fireEvent.press(screen.getByText(i18n.t('start.join')));
    expect(router.push).toHaveBeenCalledWith('/join');
  });
});
