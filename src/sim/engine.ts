import type { Topology, WorkloadProfile, TelemetryFrame, Alarm } from '../types/index';
import { EQUIP } from '../config/equipmentDefaults';
import { loadFactor as computeLoadFactor } from './workloads';
import { rackPower } from './power';
import { lpmToKgPerSec, deltaTFromHeat, junctionTemp } from './thermal';
import { solveSuFlow } from './hydraulics';
import { cduSecondarySupply } from './heatExchanger';
import { makePid } from './controls';
import { buildFrame } from './telemetry';
import { evaluateAlarm, type AlarmCandidate } from './alarms';

export interface Engine {
  tick: (dt: number) => TelemetryFrame;
  setAllWorkloads: (profile: WorkloadProfile) => void;
  getTopology: () => Topology;
}

/**
 * Create a deterministic simulation engine around the given topology.
 * Each `tick(dt)` advances simulation time by dt seconds, updates all rack
 * power/thermal/hydraulic state, and returns a TelemetryFrame.
 */
export function createEngine(topology: Topology): Engine {
  // Deep-clone to avoid mutating the caller's topology.
  const topo: Topology = JSON.parse(JSON.stringify(topology)) as Topology;

  let tNow = 0;
  let alarms: Alarm[] = [];
  const alarmMap: Map<string, Alarm> = new Map();

  // Per-CDU PID for pump speed control (target: supply temp setpoint).
  const cduPids: Map<string, ReturnType<typeof makePid>> = new Map();
  for (const cduId of Object.keys(topo.cdus)) {
    cduPids.set(cduId, makePid({ kp: 2.0, ki: 0.5, kd: 0, min: 20, max: 100 }));
  }

  function tick(dt: number): TelemetryFrame {
    tNow += dt;

    // ── 1. Update load factors for all racks ─────────────────────────────
    for (const rack of Object.values(topo.racks)) {
      const rackIdx = parseInt(rack.id.split('-').pop() ?? '0', 10);
      rack.loadFactor = computeLoadFactor(rack.workload, tNow, rackIdx);
    }

    // ── 2. Per-SU: hydraulics + thermal + power ──────────────────────────
    for (const su of Object.values(topo.sus)) {
      const cdu = topo.cdus[su.cduId];

      // Gather branch resistance coefficients.
      const branchKs = su.rackIds.map((rid) => topo.racks[rid].branchK);

      // Total coolant flow: proportional to pump speed.
      const totalFlow = (cdu.pumpSpeedPct / 100) * su.conservativeFlowLpm;

      // Solve parallel branch distribution.
      const { rackFlows, dpPsid } = solveSuFlow(branchKs, totalFlow);

      // CDU secondary supply temperature (from HX model).
      // Compute load on this SU.
      let suLoadKw = 0;
      for (const rackId of su.rackIds) {
        const rack = topo.racks[rackId];
        suLoadKw += rackPower(rack.loadFactor, rack.nominalPowerKw, rack.idlePowerKw).liquidKw;
      }

      const hxResult = cduSecondarySupply(suLoadKw, cdu.primarySupplyTempC, cdu.capacityKw);

      // secondarySupplyTempC tracks setpoint when not degraded.
      const baseApproach = hxResult.secondarySupplyC - cdu.primarySupplyTempC;
      const normalApproach = EQUIP.cdu.approachC;
      const excessApproach = Math.max(0, baseApproach - normalApproach);
      cdu.secondarySupplyTempC = cdu.supplyTempSetpointC + excessApproach;
      cdu.degraded = hxResult.degraded;
      cdu.capacityUsedKw = hxResult.capacityUsedKw;
      cdu.secondaryFlowLpm = totalFlow;
      cdu.secondaryDpPsid = dpPsid;

      // PID: drive pump speed to hold secondary supply near setpoint.
      const pid = cduPids.get(cdu.id);
      if (pid) {
        const pidOut = pid(cdu.supplyTempSetpointC, cdu.secondarySupplyTempC, dt);
        // PID drives pump speed up if supply is too hot, down if too cold.
        // Map: setpoint error → speed correction.
        cdu.pumpSpeedPct = Math.max(20, Math.min(100,
          50 + pidOut * 0.5  // baseline 50%, corrected by PID
        ));
      }

      // Per-rack thermal & telemetry.
      for (let i = 0; i < su.rackIds.length; i++) {
        const rack = topo.racks[su.rackIds[i]];
        const flow = rackFlows[i];
        const pwr = rackPower(rack.loadFactor, rack.nominalPowerKw, rack.idlePowerKw);

        const mdot = lpmToKgPerSec(flow);
        const dT = deltaTFromHeat(pwr.liquidKw, mdot);
        const coolantOut = cdu.secondarySupplyTempC + dT;

        // GPU junction temperature estimate.
        const gpuKw = (pwr.liquidKw / (rack.gpuCount || 1));
        const tj = junctionTemp(cdu.secondarySupplyTempC, gpuKw);
        const throttleMarginC = EQUIP.thermal.throttleLimitC - tj;

        // Update rack telemetry.
        rack.telemetry = {
          powerKw: pwr.totalKw,
          liquidHeatKw: pwr.liquidKw,
          airHeatKw: pwr.airKw,
          coolantInC: cdu.secondarySupplyTempC,
          coolantOutC: coolantOut,
          branchFlowLpm: flow,
          branchDpKpa: dpPsid * 6.895,
          hottestJunctionC: tj,
          throttleMarginC,
        };

        // Update CDU secondary return temp (mass-weighted average).
        if (i === 0) {
          cdu.secondaryReturnTempC = coolantOut;
        } else {
          // Running average.
          cdu.secondaryReturnTempC =
            (cdu.secondaryReturnTempC * i + coolantOut) / (i + 1);
        }
      }

      // Filter DP model: grows slowly with flow.
      cdu.filterDpPsid = Math.min(10, (totalFlow / su.conservativeFlowLpm) * 5);
    }

    // ── 3. Alarm evaluation ──────────────────────────────────────────────
    for (const cdu of Object.values(topo.cdus)) {
      const candidate: AlarmCandidate = {
        id: `${cdu.id}-supply-high`,
        type: 'supply_temp_high',
        severity: 'warning',
        equipmentId: cdu.id,
        measured: cdu.secondarySupplyTempC,
        threshold: EQUIP.cdu.maxSetpointC,
        unit: '°C',
        recommendedAction: 'increase primary flow or reduce IT load',
      };
      const prev = alarmMap.get(candidate.id) ?? null;
      const updated = evaluateAlarm(prev, candidate, tNow);
      if (updated) alarmMap.set(candidate.id, updated);
    }
    alarms = Array.from(alarmMap.values());

    // ── 4. Build and return telemetry frame ──────────────────────────────
    return buildFrame(topo, tNow, alarms);
  }

  function setAllWorkloads(profile: WorkloadProfile): void {
    for (const rack of Object.values(topo.racks)) {
      rack.workload = profile;
    }
  }

  function getTopology(): Topology {
    return topo;
  }

  return { tick, setAllWorkloads, getTopology };
}
