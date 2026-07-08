import type { TelemetryFrame } from '../types/index';
import type { Engine } from '../sim/engine';

// ─────────────────────────────────────────────────────────────
// Scenario type
// ─────────────────────────────────────────────────────────────

export interface ScenarioPhase {
  atSec: number;
  label: string;
  action: (engine: Engine) => void;
}

export interface Scenario {
  // Identifiers / narrative
  id: string;
  title: string;
  description: string;
  initialCondition: string;
  trigger: string;
  affectedEquipment: string;
  workloadChange: string;
  physicsResponse: string;
  controlAction: string;
  visualChange: string;
  telemetryChange: string;
  alarmBehavior: string;
  successCriteria: string;

  // Timing
  durationSec?: number;  // default 90
  warmupSec?: number;    // default 30

  // Phases (atSec measured from end of warmup / scenario t=0)
  phases: ScenarioPhase[];

  // Setup: apply initial condition before warmup
  setup: (engine: Engine) => void;

  // Evaluate post-warmup series
  evaluate: (
    series: TelemetryFrame[],
    engine: Engine,
  ) => { verdict: 'pass' | 'fail'; metrics: Record<string, number> };
}

// ─────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────

function tail<T>(arr: T[], n: number): T[] {
  return arr.slice(Math.max(0, arr.length - n));
}

// ─────────────────────────────────────────────────────────────
// Scenario 1 — dense_ramp
// ─────────────────────────────────────────────────────────────

const denseRamp: Scenario = {
  id: 'dense_ramp',
  title: 'Dense Pre-training Ramp',
  description:
    'All racks transition from idle to full dense pre-training load and the ' +
    'cooling system must keep secondary supply near setpoint with positive throttle margin.',
  initialCondition: 'All racks at idle workload.',
  trigger: 'Simultaneous workload ramp to dense_pretraining at t=5 s.',
  affectedEquipment: 'All CDUs, all racks.',
  workloadChange: 'Idle → dense_pretraining (0.02 → ~0.92 load factor).',
  physicsResponse:
    'Liquid heat per rack rises ~8.7×; CDU pump feedforward increases flow; ' +
    'HX secondary supply rises then is regulated by PID mixing valve.',
  controlAction:
    'Pump feedforward drives flow up; temperature PID modulates mixing valve to hold setpoint.',
  visualChange:
    'Rack heat maps shift from blue to amber/red; CDU flow gauges rise.',
  telemetryChange:
    'secondarySupplyTempC transient rise then settle; secondaryFlowLpm rises ~6×.',
  alarmBehavior: 'No alarms expected in a healthy facility at this capacity.',
  successCriteria:
    'max CDU secondarySupplyTempC ≤ setpoint+2°C AND min rack throttleMarginC > 0 across tail of run.',
  durationSec: 90,
  warmupSec: 30,
  phases: [
    {
      atSec: 5,
      label: 'ramp to dense_pretraining',
      action: (eng) => eng.setAllWorkloads('dense_pretraining'),
    },
  ],
  setup(eng) {
    eng.setAllWorkloads('idle');
  },
  evaluate(series, eng) {
    const topology = eng.getTopology();
    const setpoint = Object.values(topology.cdus)[0]?.supplyTempSetpointC ?? 40;
    const last20 = tail(series, 20);
    let maxSupply = -Infinity;
    let minMargin = Infinity;
    for (const frame of last20) {
      for (const cdu of Object.values(frame.cdu)) {
        if (cdu.secondarySupplyTempC > maxSupply) maxSupply = cdu.secondarySupplyTempC;
      }
      for (const rack of Object.values(frame.rack)) {
        if (rack.throttleMarginC < minMargin) minMargin = rack.throttleMarginC;
      }
    }
    const verdict =
      maxSupply <= setpoint + 2 && minMargin > 0 ? 'pass' : 'fail';
    return { verdict, metrics: { maxSupply, minMargin } };
  },
};

// ─────────────────────────────────────────────────────────────
// Scenario 2 — moe_imbalance
// ─────────────────────────────────────────────────────────────

const moeImbalance: Scenario = {
  id: 'moe_imbalance',
  title: 'MoE Spatial Imbalance',
  description:
    'Mixture-of-Experts workload creates heterogeneous per-rack load factors, ' +
    'demonstrating thermal spread across the pod.',
  initialCondition: 'All racks at idle workload.',
  trigger: 'Workload switched to moe at t=5 s.',
  affectedEquipment: 'All racks (MoE router dispatches unevenly).',
  workloadChange: 'Idle → moe (spatially skewed 0.55–0.98 load factor).',
  physicsResponse:
    'Per-rack junction temps diverge; hottest racks drive tail of distribution.',
  controlAction:
    'CDU per-zone flow stays constant; no active re-balancing in this scenario.',
  visualChange:
    'Rack heat map shows patchy hot spots across pod vs uniform dense_pretraining pattern.',
  telemetryChange:
    'hottestJunctionC spread between racks increases vs dense_pretraining baseline.',
  alarmBehavior: 'No alarms unless a rack junction exceeds margin threshold.',
  successCriteria:
    'Hottest vs average rack junction spread > 1°C AND min throttleMarginC > 0.',
  durationSec: 90,
  warmupSec: 30,
  phases: [
    {
      atSec: 5,
      label: 'switch to moe workload',
      action: (eng) => eng.setAllWorkloads('moe'),
    },
  ],
  setup(eng) {
    eng.setAllWorkloads('idle');
  },
  evaluate(series, _eng) {
    const lastFrame = series[series.length - 1];
    if (!lastFrame) return { verdict: 'fail', metrics: { spread: 0, minMargin: 0 } };
    const junctions = Object.values(lastFrame.rack).map((r) => r.hottestJunctionC);
    const margins = Object.values(lastFrame.rack).map((r) => r.throttleMarginC);
    const hottest = Math.max(...junctions);
    const avg = junctions.reduce((a, b) => a + b, 0) / junctions.length;
    const spread = hottest - avg;
    const minMargin = Math.min(...margins);
    const verdict = spread > 1 && minMargin > 0 ? 'pass' : 'fail';
    return { verdict, metrics: { spread, minMargin } };
  },
};

// ─────────────────────────────────────────────────────────────
// Scenario 3 — pump_failover
// ─────────────────────────────────────────────────────────────

const pumpFailover: Scenario = {
  id: 'pump_failover',
  title: 'CDU Pump Failover',
  description:
    'Primary pump on CDU-0 fails; the FSM transitions through failing_over (~2 s) ' +
    'then backup_active restores flow. Cooling continuity is verified.',
  initialCondition: 'All racks at dense_pretraining; CDU-0 primary pump active.',
  trigger: 'Pump fault injected into CDU-0 at t=5 s.',
  affectedEquipment: 'CDU-0 primary pump; backup pump.',
  workloadChange: 'No workload change.',
  physicsResponse:
    'pumpSpeedPct drops to 0 during failing_over (~2 s); backup restores flow; ' +
    'secondary supply temp may transiently rise.',
  controlAction:
    'Pump failover FSM: active → failing_over → backup_active; BMS monitors status.',
  visualChange:
    'CDU-0 pump indicator flashes warning then switches to backup; flow gauge dips then recovers.',
  telemetryChange:
    'pumpSpeedPct: normal → 0 → restored; secondaryFlowLpm: dip then recovery.',
  alarmBehavior: 'pump_fault alarm raised during fault; clears or persists post-failover.',
  successCriteria:
    'Backup active within 5 s of fault; secondary supply stays within ±2°C of pre-fault baseline.',
  durationSec: 90,
  warmupSec: 30,
  phases: [
    {
      atSec: 5,
      label: 'inject pump fault cdu-0',
      action: (eng) => {
        const cduId = Object.keys(eng.getTopology().cdus)[0];
        eng.injectFault('pump', cduId);
      },
    },
  ],
  setup(eng) {
    eng.setAllWorkloads('dense_pretraining');
  },
  // evaluate is called by runScenario after merging loop-detected metrics
  evaluate(series, _eng) {
    // failoverSeconds is injected by runScenario from loop detection.
    // Here we evaluate temp band: compare first 5 frames after fault (scenario sec 5)
    // vs the pre-fault baseline frames.
    const faultSec = 5;
    const preFaultFrames = series.slice(0, faultSec);
    const postFaultFrames = series.slice(faultSec + 3, faultSec + 33); // 30s window after failover
    if (preFaultFrames.length === 0 || postFaultFrames.length === 0) {
      return { verdict: 'fail', metrics: { maxTempDeviation: 999 } };
    }
    const cduIds = Object.keys(preFaultFrames[0].cdu);
    const cduId = cduIds[0];
    const baselineTemp =
      preFaultFrames.reduce((a, f) => a + (f.cdu[cduId]?.secondarySupplyTempC ?? 0), 0) /
      preFaultFrames.length;
    let maxTempDeviation = 0;
    for (const f of postFaultFrames) {
      const dev = Math.abs((f.cdu[cduId]?.secondarySupplyTempC ?? baselineTemp) - baselineTemp);
      if (dev > maxTempDeviation) maxTempDeviation = dev;
    }
    // failoverSeconds will be merged in by runScenario; here use a safe default
    const tempBandOk = maxTempDeviation <= 2;
    // verdict is overridden by runScenario after merging failoverSeconds
    return {
      verdict: tempBandOk ? 'pass' : 'fail',
      metrics: { maxTempDeviation },
    };
  },
};

// ─────────────────────────────────────────────────────────────
// Scenario 4 — leak_detection
// ─────────────────────────────────────────────────────────────

const leakDetection: Scenario = {
  id: 'leak_detection',
  title: 'Leak Detection Response',
  description:
    'A leak fault is injected into CDU-0. The leak detector raises a critical alarm ' +
    'within 2 s; facility flow remains stable (no CDU auto-shutdown).',
  initialCondition: 'All racks at dense_pretraining; CDU-0 healthy.',
  trigger: 'Leak fault injected into CDU-0 at t=5 s.',
  affectedEquipment: 'CDU-0 leak detector.',
  workloadChange: 'No workload change.',
  physicsResponse:
    'leakDetected flag set on CDU-0; flow model continues (no physical flow loss in this model).',
  controlAction:
    'BMS raises leak_detected alarm; operator prompted to isolate CDU.',
  visualChange:
    'CDU-0 shows leak indicator; alarm panel shows critical leak alarm.',
  telemetryChange:
    'leakDetected: false → true on CDU-0; leak_detected alarm appears in alarm list.',
  alarmBehavior: 'leak_detected critical alarm raised within 1 tick of fault injection.',
  successCriteria:
    'leak alarm detected within 2 s AND CDU-0 secondaryFlowLpm remains > 0 (no collapse).',
  durationSec: 90,
  warmupSec: 30,
  phases: [
    {
      atSec: 5,
      label: 'inject leak fault cdu-0',
      action: (eng) => {
        const cduId = Object.keys(eng.getTopology().cdus)[0];
        eng.injectFault('leak', cduId);
      },
    },
  ],
  setup(eng) {
    eng.setAllWorkloads('dense_pretraining');
  },
  evaluate(series, eng) {
    const cduId = Object.keys(eng.getTopology().cdus)[0];
    const faultSec = 5;
    // Find first frame at or after faultSec with leak alarm
    let detectSeconds = Infinity;
    for (let i = faultSec; i < series.length; i++) {
      const frame = series[i];
      const hasLeakAlarm = frame.alarms.some(
        (a) => a.type === 'leak_detected' && a.equipmentId === cduId && a.active,
      );
      if (hasLeakAlarm) {
        detectSeconds = i - faultSec;
        break;
      }
    }
    // Verify flow didn't collapse post-fault
    const postFaultFrames = series.slice(faultSec);
    const minFlow = postFaultFrames.reduce(
      (m, f) => Math.min(m, f.cdu[cduId]?.secondaryFlowLpm ?? Infinity),
      Infinity,
    );
    const detected = detectSeconds <= 2;
    const flowStable = minFlow > 0;
    const verdict = detected && flowStable ? 'pass' : 'fail';
    return { verdict, metrics: { detectSeconds, minFlow } };
  },
};

// ─────────────────────────────────────────────────────────────
// Scenario 5 — hot_day
// ─────────────────────────────────────────────────────────────

const hotDay: Scenario = {
  id: 'hot_day',
  title: 'Hot Day — Ambient Thermal Coupling',
  description:
    'Outdoor dry-bulb temperature ramps from 25°C to 40°C in four steps, ' +
    'demonstrating how ambient conditions propagate through the primary water plant ' +
    'and raise CDU secondary supply temperatures.',
  initialCondition: 'Dense pre-training at nominal ambient (25°C).',
  trigger: 'Ambient temperature stepped: 30°C at t=5, 34°C at t=15, 38°C at t=25, 40°C at t=35.',
  affectedEquipment: 'Water plant, all CDUs.',
  workloadChange: 'No workload change; workload stays at dense_pretraining.',
  physicsResponse:
    'Rising ambient raises primary supply (coupling factor 0.6 per °C above baseline); ' +
    'CDU approach temp propagates rise into secondary supply.',
  controlAction:
    'PID mixing valve adjusts to compensate; may not fully cancel a large ambient rise.',
  visualChange:
    'Water plant primary supply gauge rises; CDU secondary supply temps trend up.',
  telemetryChange:
    'primarySupplyTempC rises; secondarySupplyTempC follows with some PID attenuation.',
  alarmBehavior:
    'supply_temp_high warning may appear if secondary supply approaches 45°C.',
  successCriteria:
    'primaryRise > 0 (coupling demonstrated) AND maxSecondarySupply increased vs baseline.',
  durationSec: 60,
  warmupSec: 30,
  phases: [
    {
      atSec: 5,
      label: 'ambient 30°C',
      action: (eng) => eng.setAmbient({ dryBulbC: 30 }),
    },
    {
      atSec: 15,
      label: 'ambient 34°C',
      action: (eng) => eng.setAmbient({ dryBulbC: 34 }),
    },
    {
      atSec: 25,
      label: 'ambient 38°C',
      action: (eng) => eng.setAmbient({ dryBulbC: 38 }),
    },
    {
      atSec: 35,
      label: 'ambient 40°C',
      action: (eng) => eng.setAmbient({ dryBulbC: 40 }),
    },
  ],
  setup(eng) {
    eng.setAllWorkloads('dense_pretraining');
    eng.setAmbient({ dryBulbC: 25 });
  },
  evaluate(series, _eng) {
    if (series.length < 10) return { verdict: 'fail', metrics: { primaryRise: 0, maxSecondarySupply: 0 } };
    // Baseline: average of first 5 frames (before any phase triggers)
    const baselineFrames = series.slice(0, 5);
    const cduIds = Object.keys(baselineFrames[0].cdu);
    const baselinePrimary =
      baselineFrames.reduce((a, f) => a + (f.cdu[cduIds[0]]?.primarySupplyTempC ?? 0), 0) /
      baselineFrames.length;
    const baselineSecondary =
      baselineFrames.reduce(
        (a, f) =>
          a +
          Math.max(...Object.values(f.cdu).map((c) => c.secondarySupplyTempC)),
        0,
      ) / baselineFrames.length;

    // Tail: last 10 frames
    const tailFrames = tail(series, 10);
    const finalPrimary =
      tailFrames.reduce((a, f) => a + (f.cdu[cduIds[0]]?.primarySupplyTempC ?? 0), 0) /
      tailFrames.length;
    const maxSecondarySupply = Math.max(
      ...tailFrames.flatMap((f) => Object.values(f.cdu).map((c) => c.secondarySupplyTempC)),
    );
    const primaryRise = finalPrimary - baselinePrimary;
    const secondaryIncreased = maxSecondarySupply > baselineSecondary;
    const verdict = primaryRise > 0 && secondaryIncreased ? 'pass' : 'fail';
    return { verdict, metrics: { primaryRise, maxSecondarySupply } };
  },
};

// ─────────────────────────────────────────────────────────────
// Exported catalog
// ─────────────────────────────────────────────────────────────

export const SCENARIOS: Scenario[] = [
  denseRamp,
  moeImbalance,
  pumpFailover,
  leakDetection,
  hotDay,
];
