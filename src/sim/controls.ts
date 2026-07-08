// ──────────────────────────────────────────────────────────────
// PID Controller
// ──────────────────────────────────────────────────────────────

export interface PidCfg {
  kp: number;
  ki: number;
  kd: number;
  min: number;
  max: number;
}

/**
 * Creates a stateful PID controller function.
 * Anti-windup: integral is backed out when output saturates.
 */
export function makePid(cfg: PidCfg): (setpoint: number, actual: number, dt: number) => number {
  let integral = 0;
  let prevErr = 0;
  return (setpoint: number, actual: number, dt: number): number => {
    const err = setpoint - actual;
    integral += err * dt;
    const deriv = (err - prevErr) / dt;
    prevErr = err;
    let u = cfg.kp * err + cfg.ki * integral + cfg.kd * deriv;
    if (u > cfg.max) {
      u = cfg.max;
      integral -= err * dt; // anti-windup
    }
    if (u < cfg.min) {
      u = cfg.min;
      integral -= err * dt; // anti-windup
    }
    return u;
  };
}

// ──────────────────────────────────────────────────────────────
// Feedforward (pump speed from IT load)
// ──────────────────────────────────────────────────────────────

/**
 * Simple feedforward: maps IT load fraction to pump speed %.
 * Returns 20–100 % speed proportional to itLoadKw / nominalKw.
 */
export function feedforward(itLoadKw: number, nominalKw: number): number {
  return 20 + 80 * Math.min(1, itLoadKw / nominalKw);
}

// ──────────────────────────────────────────────────────────────
// Pump Failover FSM
// ──────────────────────────────────────────────────────────────

export type PumpFsmState = 'active' | 'failing_over' | 'backup_active';

export interface PumpFsm {
  state: PumpFsmState;
  tInState: number;
  tSinceFault?: number;
}

/**
 * One-step transition for the pump failover finite-state machine.
 *   active       → (fault) → failing_over (tSinceFault = 0)
 *   failing_over → (tSinceFault ≥ 2 s) → backup_active
 *   backup_active: stays; accumulates tSinceFault for observability
 */
export function pumpFailoverStep(fsm: PumpFsm, fault: boolean, dt: number): PumpFsm {
  const t = fsm.tInState + dt;

  if (fsm.state === 'active') {
    if (fault) {
      return { state: 'failing_over', tInState: 0, tSinceFault: 0 };
    }
    return { ...fsm, tInState: t };
  }

  if (fsm.state === 'failing_over') {
    const tSinceFault = (fsm.tSinceFault ?? 0) + dt;
    if (tSinceFault >= 2) {
      return { state: 'backup_active', tInState: 0, tSinceFault };
    }
    return { state: 'failing_over', tInState: t, tSinceFault };
  }

  // backup_active: accumulate time for telemetry / alarm purposes
  return { ...fsm, tInState: t, tSinceFault: (fsm.tSinceFault ?? 0) + dt };
}

// ──────────────────────────────────────────────────────────────
// CDU Group Failover FSM (analogous to pump failover)
// ──────────────────────────────────────────────────────────────

export type CduFsmState = 'active' | 'failing_over' | 'backup_active';

export interface CduGroupFsm {
  state: CduFsmState;
  tInState: number;
  tSinceFault?: number;
}

/**
 * One-step transition for a CDU-group failover FSM.
 * Analogous to pumpFailoverStep but operates on CDU groups.
 */
export function cduGroupFailoverStep(fsm: CduGroupFsm, fault: boolean, dt: number): CduGroupFsm {
  const t = fsm.tInState + dt;

  if (fsm.state === 'active') {
    if (fault) {
      return { state: 'failing_over', tInState: 0, tSinceFault: 0 };
    }
    return { ...fsm, tInState: t };
  }

  if (fsm.state === 'failing_over') {
    const tSinceFault = (fsm.tSinceFault ?? 0) + dt;
    if (tSinceFault >= 2) {
      return { state: 'backup_active', tInState: 0, tSinceFault };
    }
    return { state: 'failing_over', tInState: t, tSinceFault };
  }

  return { ...fsm, tInState: t, tSinceFault: (fsm.tSinceFault ?? 0) + dt };
}
