import type { WorkloadProfile } from '../types/index';
import { makeRng } from '../utils/seededRng';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Deterministic 0..1 load factor for a rack running `profile` at time `tSec`.
 * `rackSeed` provides per-rack spatial variation (phase / skew / active-idle).
 */
export function loadFactor(profile: WorkloadProfile, tSec: number, rackSeed: number): number {
  switch (profile) {
    case 'dense_pretraining': {
      // Steady 0.85–0.98 base sine, periodic checkpoint dip to ~0.4 for ~10s every 300s.
      const period = 300;
      const phase = tSec % period;
      if (phase < 10) {
        // checkpoint dip
        return clamp(0.4 + 0.03 * Math.sin(tSec * 0.7), 0.35, 0.5);
      }
      const rng = makeRng(rackSeed * 1000 + Math.floor(tSec / period));
      const base = 0.915 + 0.045 * Math.sin(tSec * 0.05) + 0.01 * (rng() - 0.5);
      return clamp(base, 0.85, 0.98);
    }
    case 'moe': {
      // 0.65–0.95 mean with per-rackSeed spatial skew so different seeds differ.
      const rng = makeRng(rackSeed * 1000 + 7);
      const skew = (rng() - 0.5) * 0.25; // per-rack offset
      const base = 0.8 + skew + 0.1 * Math.sin(tSec * 0.08 + rackSeed);
      return clamp(base, 0.55, 0.98);
    }
    case 'fine_tuning': {
      // rackSeed decides active (~40%) vs idle.
      const rng = makeRng(rackSeed * 1000 + 3);
      const active = rng() < 0.4;
      if (!active) return 0.02;
      const rng2 = makeRng(rackSeed * 1000 + Math.floor(tSec / 60));
      return clamp(0.75 + 0.15 * Math.sin(tSec * 0.06) + 0.05 * (rng2() - 0.5), 0.6, 0.9);
    }
    case 'rlhf': {
      // Bursty sawtooth, period ~120s, high variance.
      const period = 120;
      const phase = (tSec % period) / period; // 0..1 rising sawtooth
      const rng = makeRng(rackSeed * 1000 + Math.floor(tSec / period));
      const noise = (rng() - 0.5) * 0.1;
      // sawtooth from ~0.3 up to ~0.95 then reset
      return clamp(0.3 + 0.65 * phase + noise, 0.15, 0.98);
    }
    case 'inference': {
      // Spiky: prefill spikes on top of a lower decode plateau; lower average.
      const plateau = 0.45;
      const spikePeriod = 15;
      const inSpike = tSec % spikePeriod < 3;
      const rng = makeRng(rackSeed * 1000 + Math.floor(tSec / spikePeriod));
      const jitter = (rng() - 0.5) * 0.1;
      const base = plateau + (inSpike ? 0.35 : 0) + jitter;
      return clamp(base, 0.1, 0.95);
    }
    case 'checkpoint':
      return clamp(0.35 + 0.02 * Math.sin(tSec * 0.5), 0.3, 0.4);
    case 'burn_in':
      return 1.0;
    case 'idle':
    default:
      // Near-zero incremental load: the rack still draws its idle baseline
      // power (P_idle) in the power model, so the load factor here is ~0.
      return 0.02;
  }
}
