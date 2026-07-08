import { describe, it, expect } from 'vitest';
import { makePid, pumpFailoverStep, type PumpFsm } from './controls';
describe('PID controller', () => {
  it('drives actuator to reduce error over iterations', () => {
    const pid = makePid({ kp: 0.5, ki: 0.1, kd: 0, min: 0, max: 100 });
    let actual = 0; const setpoint = 50;
    for (let i = 0; i < 200; i++) { const u = pid(setpoint, actual, 1); actual += (u - actual) * 0.1; }
    expect(Math.abs(actual - setpoint)).toBeLessThan(2);
  });
  it('clamps output to [min,max]', () => {
    const pid = makePid({ kp: 100, ki: 0, kd: 0, min: 0, max: 100 });
    expect(pid(1000, 0, 1)).toBe(100);
  });
});
describe('pump failover FSM', () => {
  it('transitions active->failover->backup within 5 s of a fault', () => {
    let fsm: PumpFsm = { state: 'active', tInState: 0 };
    fsm = pumpFailoverStep(fsm, true, 1);
    for (let i = 0; i < 5; i++) fsm = pumpFailoverStep(fsm, true, 1);
    expect(fsm.state).toBe('backup_active');
    expect(fsm.tSinceFault).toBeLessThanOrEqual(5);
  });
});
