import { describe, it, expect } from 'vitest';
import { rackPower } from './power';
import { EQUIP } from '../config/equipmentDefaults';
describe('rack power model', () => {
  it('P = P_idle + lf*(P_nom - P_idle)', () => { const p = rackPower(1.0, EQUIP.rack.nominalPowerKw, EQUIP.rack.idleFraction*132); expect(p.totalKw).toBeCloseTo(132, 3); });
  it('idle at lf=0 equals idle power', () => { const p = rackPower(0, 132, 15.84); expect(p.totalKw).toBeCloseTo(15.84, 2); });
  it('heat split: liquid + air + aux = total, air > 0 at full', () => { const p = rackPower(1.0, 132, 15.84); expect(p.liquidKw + p.airKw + p.auxKw).toBeCloseTo(p.totalKw, 3); expect(p.airKw).toBeGreaterThan(0); });
  it('energy conservation holds at partial load (lf=0.5) and idle (lf=0.02)', () => {
    for (const lf of [0.5, 0.02, 0.25, 0.75]) {
      const p = rackPower(lf, 132, 15.84);
      expect(p.liquidKw + p.airKw + p.auxKw).toBeCloseTo(p.totalKw, 6);
      expect(p.liquidKw).toBeGreaterThanOrEqual(0);
      expect(p.airKw).toBeGreaterThan(0);
    }
  });
});
