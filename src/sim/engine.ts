import type {
  Topology, TelemetryFrame, WorkloadProfile, ControlMode, AmbientConditions, Alarm,
} from '../types/index';
import { EQUIP } from '../config/equipmentDefaults';
import { loadFactor } from './workloads';
import { rackPower } from './power';
import { deltaTFromHeat, junctionTemp, lpmToKgPerSec } from './thermal';
import { solveSuFlow, branchDp } from './hydraulics';
import { cduSecondarySupply } from './heatExchanger';
import { makePid, feedforward, pumpFailoverStep, type PumpFsm } from './controls';
import { evaluateAlarm, type AlarmCandidate } from './alarms';
import { buildFrame, makeHistory, type HistorySeries } from './telemetry';
import { makeBmsState, bmsStep, shedWorkload, type BmsState } from './bms';

type FaultKind = 'pump' | 'cdu' | 'leak' | 'power' | 'filter';

interface CduControl {
  tempPid: (sp: number, actual: number, dt: number) => number;
  dpPid: (sp: number, actual: number, dt: number) => number;
  flowPid: (sp: number, actual: number, dt: number) => number;
  fsm: PumpFsm;
  valveOffsetC: number;
}

export interface Engine {
  tick(dt: number): TelemetryFrame;
  setAllWorkloads(p: WorkloadProfile): void;
  setRackWorkload(id: string, p: WorkloadProfile): void;
  setSetpoint(cduId: string, c: number): void;
  setControlMode(cduId: string, m: ControlMode): void;
  injectFault(kind: FaultKind, id: string): void;
  clearFault(kind: FaultKind, id: string): void;
  setAmbient(a: Partial<AmbientConditions>): void;
  getTopology(): Topology;
  getHistory(): HistorySeries;
}

/**
 * Deterministic 1 Hz simulation engine. Each `tick(dt)` advances sim time by
 * `dt` seconds and runs the spec §11 sequence over the topology, mutating node
 * telemetry in place and returning a TelemetryFrame.
 */
export function createEngine(topology: Topology): Engine {
  let t = 0;
  const history = makeHistory();
  let bms: BmsState = makeBmsState(EQUIP.cdu.supplySetpointC);

  // Persistent per-CDU controllers keyed by cduId.
  const controls: Record<string, CduControl> = {};
  for (const cdu of Object.values(topology.cdus)) {
    controls[cdu.id] = {
      tempPid: makePid({ kp: 0.6, ki: 0.25, kd: 0, min: 0, max: 15 }),
      dpPid: makePid({ kp: 2, ki: 0.5, kd: 0, min: 30, max: 100 }),
      flowPid: makePid({ kp: 0.05, ki: 0.02, kd: 0, min: 30, max: 100 }),
      fsm: { state: 'active', tInState: 0, tSinceFault: 0 },
      valveOffsetC: EQUIP.cdu.supplySetpointC - (EQUIP.waterPlant.primarySupplyC + EQUIP.cdu.approachC),
    };
  }

  // Alarm persistence keyed by alarm id.
  const alarmState: Record<string, Alarm> = {};

  // Active faults by kind.
  const faults: Record<FaultKind, Set<string>> = {
    pump: new Set(),
    cdu: new Set(),
    leak: new Set(),
    power: new Set(),
    filter: new Set(),
  };

  // Deterministic per-rack seed for spatial variation.
  const rackSeeds: Record<string, number> = {};
  let seedCounter = 0;
  for (const r of Object.values(topology.racks)) rackSeeds[r.id] = seedCounter++;

  function tick(dt: number): TelemetryFrame {
    t += dt;

    // Ambient coupling: rising outdoor dry-bulb raises primary supply linearly.
    // Factor 0.6 keeps the effect physically plausible without destabilising
    // existing tests (at EQUIP.ambient.dryBulbC = 25 the delta is 0).
    const ambientDelta = Math.max(
      0,
      topology.facility.ambient.dryBulbC - EQUIP.ambient.dryBulbC,
    );
    const primarySupplyC =
      EQUIP.waterPlant.primarySupplyC + ambientDelta * 0.6;
    topology.facility.waterPlant.primarySupplyC = primarySupplyC;
    const throttleLimit = EQUIP.thermal.throttleLimitC;

    // 1–2: per-rack load factor, power, heat split.
    for (const rack of Object.values(topology.racks)) {
      const effectiveWorkload = shedWorkload(rack.workload, bms.shedFraction);
      const lf = loadFactor(effectiveWorkload, t, rackSeeds[rack.id]);
      rack.loadFactor = lf;
      const ps = rackPower(lf, rack.nominalPowerKw, rack.idlePowerKw);
      const tel = rack.telemetry;
      tel.powerKw = ps.totalKw;
      tel.liquidHeatKw = ps.liquidKw;
      tel.airHeatKw = ps.airKw;
    }

    // 4–11: per-SU hydraulics + per-CDU control + thermal.
    for (const su of Object.values(topology.sus)) {
      const cdu = topology.cdus[su.cduId];
      const ctrl = controls[cdu.id];
      const racks = su.rackIds.map((id) => topology.racks[id]);

      const suLiquidKw = racks.reduce((a, r) => a + r.telemetry.liquidHeatKw, 0);
      const suItKw = racks.reduce((a, r) => a + r.telemetry.powerKw, 0);

      // 7: pump feedforward from SU IT load + failover FSM.
      const pumpFault = faults.pump.has(cdu.id);
      ctrl.fsm = pumpFailoverStep(ctrl.fsm, pumpFault, dt);
      const ffSpeed = feedforward(suItKw, su.nominalPowerKw);
      const nominalFlow =
        topology.facility.sizing === 'conservative'
          ? su.conservativeFlowLpm
          : su.liquidOnlyFlowLpm;
      const pumpSpeed = ctrl.fsm.state === 'failing_over' ? 0 : ffSpeed;
      cdu.pumpSpeedPct = pumpSpeed;
      // 80% speed ≈ nominal flow.
      const secondaryFlow = (nominalFlow * (pumpSpeed / 100)) / 0.8;

      // 5: solve per-rack parallel branch flows.
      const branchKs = racks.map((r) => r.branchK);
      const { rackFlows, dpPsid } = solveSuFlow(branchKs, Math.max(1, secondaryFlow));
      cdu.secondaryFlowLpm = secondaryFlow;
      cdu.secondaryDpPsid = dpPsid;

      // 6: per-rack branch DP + flow assignment.
      racks.forEach((r, i) => {
        r.telemetry.branchFlowLpm = rackFlows[i];
        r.telemetry.branchDpKpa = branchDp(r.branchK, rackFlows[i]);
      });

      // 8: HX secondary supply with capacity clamp (cdu fault derates capacity).
      const cduFault = faults.cdu.has(cdu.id);
      const effectiveCapacity = cduFault ? EQUIP.cdu.capacityKw * 0.4 : EQUIP.cdu.capacityKw;
      const hx = cduSecondarySupply(suLiquidKw, primarySupplyC, effectiveCapacity);
      cdu.degraded = hx.degraded;
      cdu.capacityUsedKw = hx.capacityUsedKw;
      cdu.primarySupplyTempC = primarySupplyC;

      // 9: temp control — mixing valve modulated so secondary supply tracks setpoint.
      const measured = hx.secondarySupplyC + ctrl.valveOffsetC;
      ctrl.valveOffsetC = ctrl.tempPid(cdu.supplyTempSetpointC, measured, dt);
      const secondarySupplyC = hx.secondarySupplyC + ctrl.valveOffsetC;
      cdu.secondarySupplyTempC = secondarySupplyC;

      // secondary/primary return temps: supply + ΔT from liquid heat over flow.
      const mdot = lpmToKgPerSec(secondaryFlow);
      const rawDelta = deltaTFromHeat(suLiquidKw, mdot);
      const returnDelta = Number.isFinite(rawDelta) ? Math.min(rawDelta, 40) : 0;
      cdu.secondaryReturnTempC = secondarySupplyC + returnDelta;
      cdu.primaryReturnTempC = primarySupplyC + returnDelta * 0.9;

      // filter clog / DP (fault-driven) and leak flag.
      if (faults.filter.has(cdu.id)) {
        cdu.filterClogPct = Math.min(100, cdu.filterClogPct + dt * 2);
      }
      cdu.filterDpPsid = 2 + (cdu.filterClogPct / 100) * 20;
      cdu.leakDetected = faults.leak.has(cdu.id);

      // 10–11: per-rack inlet/outlet, junction temp, throttle margin.
      racks.forEach((r) => {
        const tel = r.telemetry;
        tel.coolantInC = secondarySupplyC;
        const rMdot = lpmToKgPerSec(Math.max(1, tel.branchFlowLpm));
        const rDelta = deltaTFromHeat(tel.liquidHeatKw, rMdot);
        tel.coolantOutC = secondarySupplyC + (Number.isFinite(rDelta) ? Math.min(rDelta, 40) : 0);
        const perGpuKw = tel.liquidHeatKw / r.gpuCount;
        const tj = junctionTemp(tel.coolantInC, perGpuKw);
        tel.hottestJunctionC = tj;
        tel.throttleMarginC = throttleLimit - tj;
      });
    }

    // 3: electrical rollup up the tree.
    rollupElectrical(topology);

    // 12: alarms over thresholds.
    const alarms: Alarm[] = [];
    for (const cdu of Object.values(topology.cdus)) {
      const su = topology.sus[cdu.suId];
      const minMargin = Math.min(...su.rackIds.map((id) => topology.racks[id].telemetry.throttleMarginC));
      const candidates: AlarmCandidate[] = [
        { id: `${cdu.id}-supply-high`, type: 'supply_temp_high', severity: 'warning', equipmentId: cdu.id, measured: cdu.secondarySupplyTempC, threshold: 45, unit: '°C', recommendedAction: 'increase primary flow' },
        { id: `${cdu.id}-return-high`, type: 'return_temp_high', severity: 'warning', equipmentId: cdu.id, measured: cdu.secondaryReturnTempC, threshold: 65, unit: '°C', recommendedAction: 'raise secondary flow' },
        { id: `${cdu.id}-filter-dp`, type: 'filter_dp_high', severity: 'warning', equipmentId: cdu.id, measured: cdu.filterDpPsid, threshold: EQUIP.cdu.filterDpAlarmPsid, unit: 'psid', recommendedAction: 'service filter' },
        { id: `${cdu.id}-hx-capacity`, type: 'hx_capacity_exceeded', severity: 'critical', equipmentId: cdu.id, measured: cdu.capacityUsedKw, threshold: EQUIP.cdu.capacityKw - 1, unit: 'kW', recommendedAction: 'shed load' },
        { id: `${cdu.id}-junction-margin`, type: 'junction_margin_low', severity: 'warning', equipmentId: cdu.id, measured: 10 - minMargin, threshold: 5, unit: '°C', recommendedAction: 'increase cooling' },
      ];
      if (cdu.leakDetected) {
        candidates.push({ id: `${cdu.id}-leak`, type: 'leak_detected', severity: 'critical', equipmentId: cdu.id, measured: 1, threshold: 0.5, unit: '', recommendedAction: 'isolate CDU' });
      }
      if (faults.pump.has(cdu.id)) {
        candidates.push({ id: `${cdu.id}-pump-fault`, type: 'pump_fault', severity: 'critical', equipmentId: cdu.id, measured: 1, threshold: 0.5, unit: '', recommendedAction: 'switch to backup pump' });
      }
      for (const cand of candidates) {
        const prev = alarmState[cand.id] ?? null;
        const a = evaluateAlarm(prev, cand, t);
        if (a) {
          alarmState[cand.id] = a;
          if (a.active) alarms.push(a);
        }
      }
    }

    // 13: BMS supervisory state, load-shed, CDU-group failover.
    bms = bmsStep(bms, topology, dt, faults.cdu.size > 5);

    // water plant heat rejection rollup.
    const totalHeatKw = Object.values(topology.racks).reduce(
      (a, r) => a + r.telemetry.liquidHeatKw, 0);
    topology.facility.waterPlant.rejectionLoadKw = totalHeatKw;
    topology.facility.waterPlant.primaryReturnC =
      primarySupplyC + Math.min(15, totalHeatKw / (Object.values(topology.cdus).length * 200));

    // 14: assemble + record frame.
    const frame = buildFrame(topology, t, alarms);
    history.push(frame);
    return frame;
  }

  return {
    tick,
    setAllWorkloads(p) {
      for (const r of Object.values(topology.racks)) r.workload = p;
    },
    setRackWorkload(id, p) {
      if (topology.racks[id]) topology.racks[id].workload = p;
    },
    setSetpoint(cduId, c) {
      if (topology.cdus[cduId]) topology.cdus[cduId].supplyTempSetpointC = c;
    },
    setControlMode(cduId, m) {
      if (topology.cdus[cduId]) topology.cdus[cduId].controlMode = m;
    },
    injectFault(kind, id) {
      faults[kind].add(id);
    },
    clearFault(kind, id) {
      faults[kind].delete(id);
    },
    setAmbient(a) {
      Object.assign(topology.facility.ambient, a);
    },
    getTopology() {
      return topology;
    },
    getHistory() {
      return history.get();
    },
  };
}

/** Sum rack power up the electrical tree; set utilization + losses per node. */
function rollupElectrical(topology: Topology): void {
  const elec = topology.electrical;
  for (const n of Object.values(elec)) {
    n.powerKw = 0;
    n.lossesKw = 0;
  }
  // seed power shelves from their fed racks.
  for (const n of Object.values(elec)) {
    if (n.kind === 'power_shelf' && n.feedRackIds) {
      n.powerKw = n.feedRackIds.reduce(
        (a, rid) => a + (topology.racks[rid]?.telemetry.powerKw ?? 0), 0);
    }
  }
  // propagate up with a 2% distribution loss per level (iterate to fixpoint).
  let changed = true;
  let guard = 0;
  while (changed && guard < 20) {
    changed = false;
    guard++;
    for (const n of Object.values(elec)) {
      if (n.childIds.length > 0) {
        const sum = n.childIds.reduce((a, cid) => a + (elec[cid]?.powerKw ?? 0), 0);
        const withLoss = sum * 1.02;
        if (Math.abs(withLoss - n.powerKw) > 1e-6) {
          n.powerKw = withLoss;
          n.lossesKw = sum * 0.02;
          changed = true;
        }
      }
    }
  }
  for (const n of Object.values(elec)) {
    const capKw = (n.breakerRatingA * n.voltageV * Math.sqrt(3)) / 1000;
    n.utilizationPct = capKw > 0 ? Math.min(100, (n.powerKw / capKw) * 100) : 0;
  }
}
