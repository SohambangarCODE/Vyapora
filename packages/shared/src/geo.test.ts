import { describe, expect, it } from 'vitest';
import { distanceM, punchWarnings } from './geo';

const shop = { lat: 18.5204, lng: 73.8567, radiusM: 150 };
const at = (over: Partial<{ lat: number; lng: number; accuracyM: number; mocked: boolean }> = {}) => ({
  lat: 18.5204, lng: 73.8567, accuracyM: 20, mocked: false, ...over,
});

describe('distanceM', () => {
  it('two Pune points 0.0016° of longitude apart are about 169 m apart (same as the server)', () => {
    expect(distanceM({ lat: 18.5204, lng: 73.8567 }, { lat: 18.5204, lng: 73.8583 })).toBeCloseTo(169, 0);
  });
});

describe('punchWarnings', () => {
  it('inside the fence with a good fix → no warnings', () => {
    expect(punchWarnings(shop, at())).toEqual([]);
  });
  it('no shop location', () => {
    expect(punchWarnings(null, at())).toEqual(['no_shop_location']);
  });
  it('no position', () => {
    expect(punchWarnings(shop, null)).toEqual(['no_location']);
  });
  it('outside the fence', () => {
    expect(punchWarnings(shop, at({ lng: 73.8583 }))).toEqual(['outside_geofence']);
  });
  it('accuracy worse than 100 m', () => {
    expect(punchWarnings(shop, at({ accuracyM: 101 }))).toEqual(['low_accuracy']);
  });
  it('mocked location', () => {
    expect(punchWarnings(shop, at({ mocked: true }))).toEqual(['mock_location']);
  });
});
