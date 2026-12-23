import { mapRpcError } from './map-rpc-error';

describe('mapRpcError', () => {
  it('maps plan limit errors to friendly keys', () => {
    expect(mapRpcError({ message: 'PLAN_LIMIT_BUSINESSES' })).toBe('errors.planLimitBusinesses');
    expect(mapRpcError({ message: 'PLAN_LIMIT_MODULE' })).toBe('errors.planLimitModule');
  });

  it('maps network failures', () => {
    expect(mapRpcError({ message: 'TypeError: Network request failed' })).toBe('errors.network');
    expect(mapRpcError({ message: 'Failed to fetch' })).toBe('errors.network');
  });

  it('never exposes raw database text', () => {
    expect(mapRpcError({ message: 'duplicate key value violates unique constraint' })).toBe('errors.generic');
    expect(mapRpcError(null)).toBe('errors.generic');
    expect(mapRpcError(undefined)).toBe('errors.generic');
    expect(mapRpcError({})).toBe('errors.generic');
  });
});
