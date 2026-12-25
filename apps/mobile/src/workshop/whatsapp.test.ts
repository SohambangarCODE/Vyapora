import { Linking } from 'react-native';
import { openWhatsApp } from './whatsapp';

jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);

describe('openWhatsApp', () => {
  it('opens wa.me with the Indian number and the message filled in', async () => {
    expect(await openWhatsApp('98765 43210', 'Car ready & waiting')).toBe(true);
    expect(Linking.openURL).toHaveBeenCalledWith(
      'https://wa.me/919876543210?text=Car%20ready%20%26%20waiting',
    );
  });

  it('does nothing without a valid phone', async () => {
    (Linking.openURL as jest.Mock).mockClear();
    expect(await openWhatsApp(null, 'hi')).toBe(false);
    expect(await openWhatsApp('123', 'hi')).toBe(false);
    expect(Linking.openURL).not.toHaveBeenCalled();
  });
});
