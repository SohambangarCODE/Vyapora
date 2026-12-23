import { mapAuthError } from './map-auth-error';

describe('mapAuthError', () => {
  it.each([
    [{ code: 'unexpected_failure', status: 500, message: 'Error sending confirmation email' }, 'errors.emailSendFailed'],
    [{ code: 'unexpected_failure', status: 500, message: 'Error sending magic link email' }, 'errors.emailSendFailed'],
    [{ code: 'over_email_send_rate_limit', status: 429, message: 'email rate limit exceeded' }, 'errors.rateLimited'],
    [{ status: 429, message: 'For security purposes, you can only request this after 45 seconds.' }, 'errors.rateLimited'],
    [{ code: 'otp_expired', status: 403, message: 'Token has expired or is invalid' }, 'auth.invalidCode'],
    [{ message: 'Network request failed' }, 'errors.network'],
    [{ message: 'something else' }, 'errors.generic'],
    [null, 'errors.generic'],
  ])('%o → %s', (error, key) => expect(mapAuthError(error)).toBe(key));
});
