import { nextPunchKind } from './next-punch-kind';

describe('nextPunchKind', () => {
  it('nothing today → in', () => expect(nextPunchKind(null)).toBe('in'));
  it('last was in → out', () => expect(nextPunchKind('in')).toBe('out'));
  it('last was out → in', () => expect(nextPunchKind('out')).toBe('in'));
});
