import type { Topology, WorkloadProfile } from '../types/index';
import { pumpFailoverStep, type PumpFsm } from './controls';

export interface BmsState {
  supervisorySetpointC: number;
  loadShedActive: boolean;
  shedFraction: number;
  groupFsm: PumpFsm;
}

export function makeBmsState(setpointC: number): BmsState {
  return {
    supervisorySetpointC: setpointC,
    loadShedActive: false,
    shedFraction: 0,
    groupFsm: { state: 'active', tInState: 0, tSinceFault: 0 },
  };
}

/**
 * Supervisory BMS step. Detects facility-wide HX capacity exhaustion (too many
 * degraded CDUs) and engages load-shed, derating rack workloads to protect the
 * plant. Also advances the CDU-group failover FSM.
 */
export function bmsStep(
  bms: BmsState,
  topology: Topology,
  dt: number,
  groupFault = false,
): BmsState {
  const cdus = Object.values(topology.cdus);
  const degradedCount = cdus.filter((c) => c.degraded).length;
  const degradedFrac = cdus.length > 0 ? degradedCount / cdus.length : 0;

  // Load-shed engages when >20% of CDUs are over capacity.
  const loadShedActive = degradedFrac > 0.2;
  const shedFraction = loadShedActive ? Math.min(0.5, degradedFrac) : 0;

  const groupFsm = pumpFailoverStep(bms.groupFsm, groupFault, dt);

  return {
    ...bms,
    loadShedActive,
    shedFraction,
    groupFsm,
  };
}

/**
 * Return the effective workload after any BMS load-shed derate. When shedding,
 * heavy workloads are downgraded toward checkpoint to reduce heat.
 */
export function shedWorkload(workload: WorkloadProfile, shedFraction: number): WorkloadProfile {
  if (shedFraction <= 0) return workload;
  if (workload === 'idle' || workload === 'checkpoint') return workload;
  return 'checkpoint';
}
