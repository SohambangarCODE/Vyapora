import { describe, expect, it } from 'vitest';
import { leaveRequestSchema } from './leave';

const valid = { leaveTypeId: '0b6f8a1e-3c1d-4b8e-9a51-2f6d1c7e9a10', from: '2026-12-28', to: '2026-12-29', reason: ' Wedding ' };

describe('leaveRequestSchema', () => {
  it('accepts a valid request and trims the reason', () => {
    expect(leaveRequestSchema.parse(valid)).toEqual({ ...valid, reason: 'Wedding' });
  });
  it('a blank reason becomes undefined', () => {
    expect(leaveRequestSchema.parse({ ...valid, reason: '  ' }).reason).toBeUndefined();
  });
  it('to before from fails', () => {
    expect(leaveRequestSchema.safeParse({ ...valid, from: '2026-12-29', to: '2026-12-28' }).success).toBe(false);
  });
  it('a single day (to = from) is fine', () => {
    expect(leaveRequestSchema.safeParse({ ...valid, to: '2026-12-28' }).success).toBe(true);
  });
  it('201-character reason fails', () => {
    expect(leaveRequestSchema.safeParse({ ...valid, reason: 'x'.repeat(201) }).success).toBe(false);
  });
  it('a missing leave type fails', () => {
    expect(leaveRequestSchema.safeParse({ ...valid, leaveTypeId: '' }).success).toBe(false);
  });
});
