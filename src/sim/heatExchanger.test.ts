import { describe, it, expect } from 'vitest';
import { cduSecondarySupply } from './heatExchanger';
import { EQUIP } from '../config/equipmentDefaults';
describe('L2L heat exchanger', () => {
  it('within capacity: secondary supply ≈ primary supply + approach', () => {
    const r = cduSecondarySupply(800, 32, EQUIP.cdu.capacityKw);
    expect(r.secondarySupplyC).toBeCloseTo(32 + 4, 1);
    expect(r.degraded).toBe(false);
  });
  it('over capacity: degraded, secondary supply rises above nominal', () => {
    const r = cduSecondarySupply(1600, 32, EQUIP.cdu.capacityKw);
    expect(r.degraded).toBe(true);
    expect(r.secondarySupplyC).toBeGreaterThan(32 + 4);
  });
});
