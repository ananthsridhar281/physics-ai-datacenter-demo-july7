export interface PidConfig { kp: number; ki: number; kd: number; min: number; max: number; }

/**
 * Create a stateful PID controller. Call `pid(setpoint, actual, dt)` each tick;
 * returns the clamped actuator command. Integral anti-windup: the integral term
 * is only accumulated while the *unclamped* output is within [min,max] (clamp
 * back-calculation), preventing wind-up when saturated.
 */
export function makePid(cfg: PidConfig): (setpoint: number, actual: number, dt: number) => number {
  let integral = 0;
  let prevErr = 0;
  let hasPrev = false;
  return function pid(setpoint: number, actual: number, dt: number): number {
    const err = setpoint - actual;
    const deriv = hasPrev && dt > 0 ? (err - prevErr) / dt : 0;
    // tentative integral
    const tentativeIntegral = integral + err * dt;
    const rawWithTentative = cfg.kp * err + cfg.ki * tentativeIntegral + cfg.kd * deriv;
    // anti-windup: only integrate if not driving further into saturation
    if (rawWithTentative > cfg.max && err > 0) {
      // saturated high, don't wind up further
    } else if (rawWithTentative < cfg.min && err < 0) {
      // saturated low, don't wind up further
    } else {
      integral = tentativeIntegral;
    }
    const raw = cfg.kp * err + cfg.ki * integral + cfg.kd * deriv;
    prevErr = err;
    hasPrev = true;
    return Math.max(cfg.min, Math.min(cfg.max, raw));
  };
}

/**
 * Pump-speed feedforward: base 20% plus up to 80% proportional to IT load
 * fraction. Gives the PID a good starting point before trimming.
 */
export function feedforward(itLoadKw: number, nominalKw: number): number {
  return 20 + 80 * Math.min(1, itLoadKw / nominalKw);
}

export type PumpFsmState = 'active' | 'failing_over' | 'backup_active';
export interface PumpFsm { state: PumpFsmState; tInState: number; tSinceFault?: number; }

/**
 * Pump failover state machine. On a fault, `active` → `failing_over`, then after
 * >= 2 s since the fault → `backup_active`. `tSinceFault` tracks time since the
 * fault was first observed.
 */
export function pumpFailoverStep(fsm: PumpFsm, fault: boolean, dt: number): PumpFsm {
  let { state, tInState } = fsm;
  let tSinceFault = fsm.tSinceFault ?? 0;

  if (state === 'active') {
    if (fault) {
      return { state: 'failing_over', tInState: 0, tSinceFault: dt };
    }
    return { state: 'active', tInState: tInState + dt, tSinceFault: 0 };
  }

  if (state === 'failing_over') {
    tSinceFault += dt;
    if (tSinceFault >= 2) {
      return { state: 'backup_active', tInState: 0, tSinceFault };
    }
    return { state: 'failing_over', tInState: tInState + dt, tSinceFault };
  }

  // backup_active: stay latched; freeze tSinceFault at the failover instant.
  return { state: 'backup_active', tInState: tInState + dt, tSinceFault };
}

/** CDU-group failover FSM: identical shape/behavior, used at the CDU-group level. */
export const cduGroupFailoverStep = pumpFailoverStep;
