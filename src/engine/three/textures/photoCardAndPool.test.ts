import { describe, expect, it } from 'vitest';
import { blurFor } from '../cards/PhotoCard';
import {
  computeVisibilityPlan,
  selectTierForDistance,
  TextureLruStore,
} from './TexturePool';

describe('Three.js PhotoCard blurFor & TexturePool LRU', () => {
  it('blurFor is 0 at focusZ, clamped to maxBlur, and monotonically non-decreasing with distance', () => {
    expect(blurFor(5, 5, 10, 0.8)).toBe(0);
    expect(blurFor(25, 5, 10, 0.8)).toBeCloseTo(0.8, 6);

    let prev = 0;
    for (let dz = 0; dz <= 12; dz += 0.5) {
      const b = blurFor(5 + dz, 5, 10, 0.9);
      expect(b).toBeGreaterThanOrEqual(prev);
      expect(b).toBeLessThanOrEqual(0.9);
      prev = b;
    }
  });

  it('TextureLruStore evicts least recently used textures when exceeding budget', () => {
    const disposedKeys: string[] = [];
    const store = new TextureLruStore<string>(2500, (entry) => {
      disposedKeys.push(entry.key);
    });

    store.set('a', 1024, 1000, 'texA');
    store.set('b', 1024, 1000, 'texB');
    // Touch 'a' so 'b' becomes least recently used
    expect(store.get(TextureLruStore.makeKey('a', 1024))?.value).toBe('texA');

    // Adding 'c' (1000 bytes -> 3000 > 2500) must evict 'b' first
    store.set('c', 1024, 1000, 'texC');

    expect(disposedKeys).toEqual(['b@1024']);
    expect(store.has('a@1024')).toBe(true);
    expect(store.has('c@1024')).toBe(true);
    expect(store.getTotalBytes()).toBe(2000);
  });

  it('computeVisibilityPlan matches active cards at timestamp t and enforces cap <= 60', () => {
    const cards = Array.from({ length: 100 }).map((_, idx) => ({
      id: `card_${idx}`,
      assetId: `asset_${idx}`,
      startTime: idx * 0.1,
      endTime: idx * 0.1 + 12,
    }));

    const plan = computeVisibilityPlan(cards, 8.0, 0, 60);
    expect(plan.size).toBeLessThanOrEqual(60);
    expect(plan.has('card_0')).toBe(true);
    expect(plan.has('card_99')).toBe(false);

    expect(selectTierForDistance(0.5, { safeMode: false, isHero: true })).toBe(2048);
    expect(selectTierForDistance(5.0, { safeMode: false })).toBe(1024);
    expect(selectTierForDistance(15.0, { safeMode: false })).toBe(512);
    expect(selectTierForDistance(0.5, { safeMode: true, isHero: true })).toBe(1024);
  });
});
