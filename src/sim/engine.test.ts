import { describe, it, expect } from 'vitest';
import { buildTopology } from '../topology/generator';
import { createEngine } from './engine';
describe('sim engine', () => {
  it('emits a telemetry frame per tick with facility power rolled up', () => { const eng = createEngine(buildTopology('100MW','conservative')); eng.setAllWorkloads('dense_pretraining'); let frame = eng.tick(1); for (let i = 0; i < 120; i++) frame = eng.tick(1); expect(frame.t).toBeGreaterThan(0); expect(frame.facilityPowerMw).toBeGreaterThan(70); expect(frame.facilityPowerMw).toBeLessThan(105); expect(Object.keys(frame.cdu).length).toBe(95); });
  it('holds CDU secondary supply near setpoint under steady load', () => { const eng = createEngine(buildTopology('100MW','conservative')); eng.setAllWorkloads('dense_pretraining'); let frame = eng.tick(1); for (let i = 0; i < 300; i++) frame = eng.tick(1); const supplies = Object.values(frame.cdu).map(c => c.secondarySupplyTempC); const within = supplies.filter(s => Math.abs(s - 40) <= 1.5).length; expect(within / supplies.length).toBeGreaterThan(0.9); });
  it('idle facility draws ~12% of nominal', () => { const eng = createEngine(buildTopology('100MW','conservative')); const frame = eng.tick(1); expect(frame.facilityPowerMw).toBeGreaterThan(9); expect(frame.facilityPowerMw).toBeLessThan(16); });
});
