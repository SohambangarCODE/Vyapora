import { fireEvent, render, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import { usePunchQueue } from '@/attendance/punch-queue';
import { i18n, initI18n } from '@/i18n';
import { OnboardingStartScreen } from './onboarding-start-screen';

jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
jest.mock('@/lib/supabase', () => ({ supabase: { auth: { signOut: jest.fn() } } }));
jest.mock('@/auth/session-provider', () => ({ useSession: () => ({ session: { user: { id: 'user-1' } }, loading: false }) }));
jest.mock('expo-file-system', () => ({ File: jest.fn(() => ({ exists: false, delete: jest.fn() })) }));

beforeAll(() => initI18n('en'));

describe('OnboardingStartScreen', () => {
  it('offers both creating a business and joining with a code', async () => {
    await render(<OnboardingStartScreen />);
    await fireEvent.press(screen.getByText(i18n.t('start.create')));
    expect(router.push).toHaveBeenCalledWith('/create-business');
    await fireEvent.press(screen.getByText(i18n.t('start.join')));
    expect(router.push).toHaveBeenCalledWith('/join');
  });

  it('a worker removed from their only business sees why their last punches were refused', async () => {
    usePunchQueue.setState({
      punches: [{
        clientUuid: 'p1', businessId: 'biz-1', staffId: 'staff-1', kind: 'in', deviceTime: new Date().toISOString(),
        lat: null, lng: null, accuracyM: null, mocked: false, offline: true, selfieUri: null, selfieUploaded: false,
        status: 'failed', attempts: 1, lastError: 'errors.notAStaffMember', userId: 'user-1',
      }],
    });
    await render(<OnboardingStartScreen />);
    expect(screen.getByText(i18n.t('errors.notAStaffMember'), { exact: false })).toBeTruthy();
    expect(screen.getByTestId('dismiss-failed-p1')).toBeTruthy();
  });
});
