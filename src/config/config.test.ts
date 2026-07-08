import { describe, it, expect } from 'vitest';
import { EQUIP } from './equipmentDefaults';
import { FACILITY_100MW } from './facility100mw';
import { FACILITY_200MW } from './facility200mw';
describe('equipment defaults', () => {
  it('rack constants match spec', () => { expect(EQUIP.rack.gpuCount).toBe(72); expect(EQUIP.rack.cpuCount).toBe(36); expect(EQUIP.rack.nominalPowerKw).toBe(132); expect(EQUIP.rack.liquidPowerKw).toBe(115); expect(EQUIP.rack.airPowerKw).toBe(17); });
  it('flow coefficient and coolant props', () => { expect(EQUIP.flow.lpmPerKw).toBe(1.5); expect(EQUIP.coolant.densityKgM3).toBeCloseTo(1030, 0); expect(EQUIP.coolant.cpKjKgK).toBeGreaterThanOrEqual(3.7); expect(EQUIP.coolant.cpKjKgK).toBeLessThanOrEqual(3.9); });
  it('cdu envelope', () => { expect(EQUIP.cdu.capacityKw).toBe(1300); expect(EQUIP.cdu.supplySetpointC).toBe(40); expect(EQUIP.cdu.maxSetpointC).toBe(45); expect(EQUIP.cdu.approachC).toBe(4); });
});
describe('facility configs', () => {
  it('100 MW counts', () => { expect(FACILITY_100MW.halls).toBe(5); expect(FACILITY_100MW.susPerHall).toBe(19); expect(FACILITY_100MW.halls * FACILITY_100MW.susPerHall).toBe(95); expect(FACILITY_100MW.halls * FACILITY_100MW.susPerHall * 8).toBe(760); expect(FACILITY_100MW.halls * FACILITY_100MW.susPerHall * 8 * 72).toBe(54720); });
  it('200 MW counts', () => { expect(FACILITY_200MW.halls).toBe(10); expect(FACILITY_200MW.halls * FACILITY_200MW.susPerHall * 8).toBe(1520); expect(FACILITY_200MW.halls * FACILITY_200MW.susPerHall * 8 * 72).toBe(109440); });
});
