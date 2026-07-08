import { describe, it, expect } from 'vitest';
import { makeRng } from './seededRng';
describe('seeded rng', () => {
  it('is deterministic for a given seed', () => { const a = makeRng(42); const b = makeRng(42); const seqA = [a(), a(), a()]; const seqB = [b(), b(), b()]; expect(seqA).toEqual(seqB); seqA.forEach(v => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); }); });
  it('differs across seeds', () => { expect(makeRng(1)()).not.toEqual(makeRng(2)()); });
});
