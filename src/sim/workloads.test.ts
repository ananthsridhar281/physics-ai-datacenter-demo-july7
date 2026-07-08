import { describe, it, expect } from 'vitest';
import { loadFactor } from './workloads';
describe('workload profiles', () => {
  it('dense pretraining sustains 0.85–0.98 with periodic checkpoint dips', () => { const vals = Array.from({length: 600}, (_, t) => loadFactor('dense_pretraining', t, 0)); const dips = vals.filter(v => v < 0.85); expect(Math.max(...vals)).toBeLessThanOrEqual(0.98); expect(dips.length).toBeGreaterThan(0); expect(vals.filter(v => v >= 0.85 && v <= 0.98).length).toBeGreaterThan(500); });
  it('idle stays near idle fraction', () => { expect(loadFactor('idle', 100, 0)).toBeLessThanOrEqual(0.15); });
  it('moe injects per-rack spatial skew via seed', () => { const a = loadFactor('moe', 50, 0); const b = loadFactor('moe', 50, 7); expect(a).not.toBe(b); });
  it('rlhf is bursty (sawtooth): variance exceeds dense pretraining', () => { const variance = (xs: number[]) => { const m = xs.reduce((a,b)=>a+b)/xs.length; return xs.reduce((a,b)=>a+(b-m)**2,0)/xs.length; }; const rl = Array.from({length: 600}, (_, t) => loadFactor('rlhf', t, 0)); const dp = Array.from({length: 600}, (_, t) => loadFactor('dense_pretraining', t, 0)); expect(variance(rl)).toBeGreaterThan(variance(dp)); });
});
