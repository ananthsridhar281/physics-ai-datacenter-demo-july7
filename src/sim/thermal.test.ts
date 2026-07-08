import { describe, it, expect } from 'vitest';
import { deltaTFromHeat, junctionTemp, lpmToKgPerSec } from './thermal';
describe('thermal model', () => {
  it('ΔT from Q = m_dot*Cp*ΔT (115 kW at 172.5 LPM PG25 ≈ 8–11 °C)', () => { const mdot = lpmToKgPerSec(172.5); const dt = deltaTFromHeat(115, mdot); expect(dt).toBeGreaterThan(8); expect(dt).toBeLessThan(11); });
  it('higher flow reduces ΔT', () => { expect(deltaTFromHeat(115, lpmToKgPerSec(300))).toBeLessThan(deltaTFromHeat(115, lpmToKgPerSec(172.5))); });
  it('junction temp rises above coolant inlet with device heat', () => { const tj = junctionTemp(40, 1.5); expect(tj).toBeGreaterThan(40); });
});
