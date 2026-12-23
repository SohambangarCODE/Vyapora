import { pickActiveBusiness } from './pick-active-business';

describe('pickActiveBusiness', () => {
  it('keeps a stored id that is still available', () =>
    expect(pickActiveBusiness('b2', [{ id: 'b1' }, { id: 'b2' }])).toBe('b2'));
  it('falls back to the first business when the stored one is gone', () =>
    expect(pickActiveBusiness('gone', [{ id: 'b1' }, { id: 'b2' }])).toBe('b1'));
  it('uses the first business when nothing is stored', () =>
    expect(pickActiveBusiness(null, [{ id: 'b1' }])).toBe('b1'));
  it('returns null when there are no businesses', () => expect(pickActiveBusiness('b1', [])).toBeNull());
});
