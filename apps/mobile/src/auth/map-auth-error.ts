/** Turn a Supabase Auth error into an i18n key the user can act on. */
export function mapAuthError(e: { code?: string; status?: number; message?: string } | null | undefined): string {
  const code = e?.code ?? '';
  const message = e?.message ?? '';
  if (code.startsWith('over_') || e?.status === 429) return 'errors.rateLimited';
  if (code === 'otp_expired' || /expired or is invalid/i.test(message)) return 'auth.invalidCode';
  if (/error sending .*email/i.test(message)) return 'errors.emailSendFailed';
  if (message.includes('Network request failed') || message.includes('Failed to fetch')) return 'errors.network';
  return 'errors.generic';
}
