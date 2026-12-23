/** Invite codes: 6 characters without look-alikes (no I, L, O, 0, 1). Matches the database check. */
export const INVITE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const INVITE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

/** What the user typed → the stored form: upper case, whitespace removed. */
export function normalizeInviteCode(input: string): string {
  return input.replace(/\s+/g, '').toUpperCase();
}

export function isInviteCode(code: string): boolean {
  return INVITE_RE.test(code);
}
