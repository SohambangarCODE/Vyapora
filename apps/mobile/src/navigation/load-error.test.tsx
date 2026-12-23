import { fireEvent, render, screen } from '@testing-library/react-native';
import { i18n, initI18n } from '@/i18n';
import { LoadError } from './load-error';

beforeAll(() => initI18n('en'));

describe('LoadError', () => {
  it('says there is no internet only when the request never reached the server', async () => {
    await render(<LoadError error={{ message: 'TypeError: Network request failed' }} onRetry={jest.fn()} />);
    expect(screen.getByText(i18n.t('errors.network'))).toBeTruthy();
  });

  it('says the businesses could not be loaded when the server refused the request', async () => {
    await render(<LoadError error={{ message: 'permission denied for table memberships' }} onRetry={jest.fn()} />);
    expect(screen.getByText(i18n.t('errors.loadFailed'))).toBeTruthy();
    expect(screen.queryByText(i18n.t('errors.network'))).toBeNull();
  });

  it('retries when the button is pressed', async () => {
    const onRetry = jest.fn();
    await render(<LoadError error={null} onRetry={onRetry} />);
    await fireEvent.press(screen.getByText(i18n.t('common.retry')));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
