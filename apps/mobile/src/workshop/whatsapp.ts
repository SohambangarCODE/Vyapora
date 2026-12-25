import { whatsappLink } from '@vyapora/shared';
import { Linking } from 'react-native';

/**
 * Opens WhatsApp (app or web) with a message to an Indian phone number, ready for the owner to send.
 * Returns false, opening nothing, when the number isn't a valid Indian mobile number.
 */
export async function openWhatsApp(
  phone: string | null | undefined,
  text: string,
): Promise<boolean> {
  const link = whatsappLink(phone, text);
  if (!link) return false;
  await Linking.openURL(link);
  return true;
}
