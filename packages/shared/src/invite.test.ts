import { describe, expect, it } from 'vitest';
import { isInviteCode, normalizeInviteCode } from './invite';

describe('invite codes', () => {
  it('normalises typed codes: upper case, no spaces', () => {
    expect(normalizeInviteCode(' k7p2 qx ')).toBe('K7P2QX');
  });

  it('accepts only 6 characters from the allowed alphabet', () => {
    expect(isInviteCode('K7P2QX')).toBe(true);
    expect(isInviteCode('K7P2Q0')).toBe(false);
    expect(isInviteCode('K7P2Q')).toBe(false);
    expect(isInviteCode('K7P2QI')).toBe(false);
  });
});
