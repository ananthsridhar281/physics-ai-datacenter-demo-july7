import { EQUIP } from '../config/equipmentDefaults';
import { FACILITY_100MW } from '../config/facility100mw';
import { FACILITY_200MW } from '../config/facility200mw';
import { makeRng } from '../utils/seededRng';
import type {
  FacilityMode, SizingMode, Topology,
  Facility, DataHall, ScalableUnit, Rack, ComputeTray, GpuState,
  Cdu, ElectricalNode, RackTelemetry, WaterPlant, AmbientConditions,
} from '../types/index';

export function buildTopology(mode: FacilityMode, sizing: SizingMode): Topology {
  const cfg = mode === '100MW' ? FACILITY_100MW : FACILITY_200MW;
  const rng = makeRng(42);

  const halls: Record<string, DataHall> = {};
  const sus: Record<string, ScalableUnit> = {};
  const racks: Record<string, Rack> = {};
  const trays: Record<string, ComputeTray> = {};
  const gpus: Record<string, GpuState> = {};
  const cdus: Record<string, Cdu> = {};
  const electrical: Record<string, ElectricalNode> = {};

  const amb: AmbientConditions = { ...EQUIP.ambient };

  // ── Electrical root nodes ────────────────────────────────────────────────
  const utilityId   = 'elec-utility';
  const substationId = 'elec-substation';
  const mvId        = 'elec-mv';

  const utilityNode: ElectricalNode = {
    id: utilityId, kind: 'utility', name: 'Utility Grid Connection',
    parentId: null, childIds: [substationId],
    voltageV: 115000, currentA: 0, powerKw: 0, lossesKw: 0,
    breakerRatingA: 1200, utilizationPct: 0, status: 'normal',
  };
  electrical[utilityId] = utilityNode;

  const substationNode: ElectricalNode = {
    id: substationId, kind: 'substation', name: 'Main Substation',
    parentId: utilityId, childIds: [mvId],
    voltageV: 34500, currentA: 0, powerKw: 0, lossesKw: 0,
    breakerRatingA: 2000, utilizationPct: 0, status: 'normal',
  };
  electrical[substationId] = substationNode;

  const mvNode: ElectricalNode = {
    id: mvId, kind: 'mv_switchgear', name: 'MV Switchgear',
    parentId: substationId, childIds: [],
    voltageV: 13800, currentA: 0, powerKw: 0, lossesKw: 0,
    breakerRatingA: 3000, utilizationPct: 0, status: 'normal',
  };
  electrical[mvId] = mvNode;

  const hallIds: string[] = [];
  let modbusCounter = 1;

  // pre-compute derived rack constants (same for every rack)
  const idlePowerKw = EQUIP.rack.nominalPowerKw * EQUIP.rack.idleFraction;
  const throttleMarginBase = EQUIP.thermal.throttleLimitC - amb.dryBulbC;
  // shelf breaker: 1.25 × nominal load at 415 V
  const shelfBreakerA = Math.ceil(EQUIP.rack.nominalPowerKw * 1000 / 415 * 1.25);

  for (let H = 0; H < cfg.halls; H++) {
    const hallId = `hall-${H}`;
    hallIds.push(hallId);

    // Hall transformer → LV switchboard
    const xfmrId = `elec-xfmr-${H}`;
    const lvId   = `elec-lv-${H}`;

    const xfmrNode: ElectricalNode = {
      id: xfmrId, kind: 'transformer', name: `Transformer Hall ${H}`,
      parentId: mvId, childIds: [lvId],
      voltageV: 415, currentA: 0, powerKw: 0, lossesKw: 0,
      breakerRatingA: 4000, utilizationPct: 0, status: 'normal',
    };
    electrical[xfmrId] = xfmrNode;
    mvNode.childIds.push(xfmrId);

    const lvNode: ElectricalNode = {
      id: lvId, kind: 'lv_switchboard', name: `LV Switchboard Hall ${H}`,
      parentId: xfmrId, childIds: [],
      voltageV: 415, currentA: 0, powerKw: 0, lossesKw: 0,
      breakerRatingA: 4000, utilizationPct: 0, status: 'normal',
    };
    electrical[lvId] = lvNode;

    const suIds: string[] = [];
    const controlZoneIds: string[] = [];

    for (let S = 0; S < cfg.susPerHall; S++) {
      const suId         = `su-${H}-${S}`;
      const cduId        = `cdu-${suId}`;
      const controlZoneId = `zone-${hallId}-${S}`;
      suIds.push(suId);
      controlZoneIds.push(controlZoneId);

      // Busway for this SU
      const busId = `elec-busway-${suId}`;
      const busNode: ElectricalNode = {
        id: busId, kind: 'busway', name: `Busway ${suId}`,
        parentId: lvId, childIds: [],
        voltageV: 415, currentA: 0, powerKw: 0, lossesKw: 0,
        breakerRatingA: 2500, utilizationPct: 0, status: 'normal',
      };
      electrical[busId] = busNode;
      lvNode.childIds.push(busId);

      const rackIds: string[] = [];

      for (let R = 0; R < EQUIP.su.rackCount; R++) {
        const rackId  = `rack-${suId}-${R}`;
        const shelfId = `elec-shelf-${rackId}`;
        rackIds.push(rackId);

        // Power shelf
        const shelfNode: ElectricalNode = {
          id: shelfId, kind: 'power_shelf', name: `Power Shelf ${rackId}`,
          parentId: busId, childIds: [],
          voltageV: 415, currentA: 0, powerKw: 0, lossesKw: 0,
          breakerRatingA: shelfBreakerA,
          utilizationPct: 0, status: 'normal',
          feedRackIds: [rackId],
        };
        electrical[shelfId] = shelfNode;
        busNode.childIds.push(shelfId);

        // Trays and GPUs
        const trayIds: string[] = [];
        for (let T = 0; T < EQUIP.tray.perRack; T++) {
          const trayId  = `tray-${rackId}-${T}`;
          trayIds.push(trayId);
          const gpuIds: string[] = [];
          for (let G = 0; G < EQUIP.tray.gpuCount; G++) {
            const gpuId = `gpu-${trayId}-${G}`;
            gpuIds.push(gpuId);
            gpus[gpuId] = {
              id: gpuId, trayId,
              powerW: 0,
              heatFluxProxyWcm2: 0,
              junctionTempC: amb.dryBulbC,
              throttleMarginC: throttleMarginBase,
              component: 'idle',
            } satisfies GpuState;
          }
          trays[trayId] = {
            id: trayId, rackId,
            gpuCount: EQUIP.tray.gpuCount,
            cpuCount: EQUIP.tray.cpuCount,
            powerKw: 0, liquidPowerKw: 0, airPowerKw: 0,
            coolantInC: amb.dryBulbC,
            coolantOutC: amb.dryBulbC,
            pressureDropKpa: 0,
            junctionTempEstimateC: amb.dryBulbC,
            gpuIds,
          } satisfies ComputeTray;
        }

        const branchK = EQUIP.hydraulics.rackBranchK * (0.9 + 0.2 * rng());

        const telemetry: RackTelemetry = {
          powerKw: 0, liquidHeatKw: 0, airHeatKw: 0,
          coolantInC: amb.dryBulbC,
          coolantOutC: amb.dryBulbC,
          branchFlowLpm: 0, branchDpKpa: 0,
          hottestJunctionC: amb.dryBulbC,
          throttleMarginC: throttleMarginBase,
        };

        racks[rackId] = {
          id: rackId, suId, hallId,
          rowIndex: S, colIndex: R,
          gpuCount: EQUIP.rack.gpuCount,
          cpuCount: EQUIP.rack.cpuCount,
          nominalPowerKw: EQUIP.rack.nominalPowerKw,
          liquidPowerKw: EQUIP.rack.liquidPowerKw,
          airPowerKw: EQUIP.rack.airPowerKw,
          idlePowerKw,
          loadFactor: EQUIP.rack.idleFraction,
          branchK,
          trayIds,
          workload: 'idle',
          telemetry,
          status: 'normal',
        } satisfies Rack;
      }

      // CDU
      const primarySupplyC       = EQUIP.waterPlant.primarySupplyC;
      const secondarySupplyTempC = primarySupplyC + EQUIP.cdu.approachC;
      cdus[cduId] = {
        id: cduId, suId,
        type: 'L2L_in_row',
        capacityKw: EQUIP.cdu.capacityKw,
        supplyTempSetpointC: EQUIP.cdu.supplySetpointC,
        secondarySupplyTempC,
        secondaryReturnTempC: secondarySupplyTempC,   // same at init per spec
        primarySupplyTempC: primarySupplyC,
        primaryReturnTempC: primarySupplyC,            // same at init per spec
        secondaryFlowLpm: 0,
        secondaryDpPsid: 0,
        pumpSpeedPct: 30,
        pumpState: 'normal',
        backupPumpState: 'normal',
        controlMode: 'constant_dp',
        capacityUsedKw: 0,
        degraded: false,
        chemistry: { ...EQUIP.chemistry },
        leakDetected: false,
        filterDpPsid: 0,
        filterClogPct: 0,
        modbusAddress: modbusCounter++,
        modbusOnline: true,
        snmpOnline: true,
        status: 'normal',
      } satisfies Cdu;

      sus[suId] = {
        id: suId, hallId,
        rowIndex: S,
        rackCount: EQUIP.su.rackCount,
        nominalPowerKw: EQUIP.su.nominalPowerKw,
        conservativeFlowLpm: EQUIP.su.conservativeFlowLpm,
        liquidOnlyFlowLpm: EQUIP.su.liquidOnlyFlowLpm,
        cduId,
        rackIds,
        controlZoneId,
      } satisfies ScalableUnit;
    }

    halls[hallId] = {
      id: hallId,
      name: `Hall ${H}`,
      itPowerMw: cfg.susPerHall * EQUIP.su.nominalPowerKw / 1000,   // 19 × 1.056 = 20.064 MW
      suIds,
      rows: Math.ceil(cfg.susPerHall / 4),   // 5 rows of up to 4 SUs each
      controlZoneIds,
    } satisfies DataHall;
  }

  const waterPlant: WaterPlant = {
    primaryPumpSpeedPct: 40,
    primarySupplyC: EQUIP.waterPlant.primarySupplyC,
    primaryReturnC: EQUIP.waterPlant.primarySupplyC,
    dryCoolerApproachC: EQUIP.waterPlant.dryCoolerApproachC,
    rejectionCapacityKw: cfg.targetItPowerMw * 1000 * 1.2,
    rejectionLoadKw: 0,
    status: 'normal',
  };

  const facility: Facility = {
    id: 'facility',
    name: cfg.name,
    mode: cfg.mode,
    sizing,
    targetItPowerMw: cfg.targetItPowerMw,
    hallIds,
    ambient: amb,
    waterPlant,
  };

  return {
    facility,
    halls,
    sus,
    racks,
    trays,
    gpus,
    cdus,
    electrical,
    rootElectricalId: utilityId,
  };
}
