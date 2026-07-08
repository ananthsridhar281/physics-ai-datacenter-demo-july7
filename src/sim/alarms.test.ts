import { describe, it, expect } from 'vitest';
import { evaluateAlarm } from './alarms';
describe('alarm manager', () => {
  it('raises above threshold; clears only well below (hysteresis deadband)', () => {
    let a = evaluateAlarm(null, { id:'cdu1-supply-high', type:'supply_temp_high',
      severity:'warning', equipmentId:'cdu1', measured: 46, threshold: 45, unit:'°C',
      recommendedAction:'increase primary flow' }, 0);
    expect(a?.active).toBe(true);
    a = evaluateAlarm(a, { ...a!, measured: 44.9 }, 5);
    expect(a?.active).toBe(true);
    a = evaluateAlarm(a, { ...a!, measured: 43 }, 10);
    expect(a?.active).toBe(false);
  });
});
