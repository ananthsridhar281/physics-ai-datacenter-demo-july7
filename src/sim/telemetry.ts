import type { Topology, TelemetryFrame, Alarm, Cdu, RackTelemetry } from '../types/index';

/** Fields of a Cdu that appear in a telemetry frame. */
type CduFrame = Pick<
  Cdu,
  | 'secondarySupplyTempC'
  | 'secondaryReturnTempC'
  | 'primarySupplyTempC'
  | 'primaryReturnTempC'
  | 'secondaryFlowLpm'
  | 'secondaryDpPsid'
  | 'pumpSpeedPct'
  | 'capacityUsedKw'
  | 'degraded'
  | 'filterDpPsid'
>;

const MAX_SAMPLES = 600;

export interface HistorySeries {
  facilityPowerMw: number[];
  facilityHeatMw: number[];
  activeRacks: number[];
  t: number[];
}

/** Assemble a TelemetryFrame from the current (already-updated) topology state. */
export function buildFrame(topology: Topology, t: number, alarms: Alarm[]): TelemetryFrame {
  let facilityPowerKw = 0;
  let facilityHeatKw = 0;
  let activeRacks = 0;

  const hallPowerMw: Record<string, number> = {};
  const rack: Record<string, RackTelemetry> = {};

  for (const hallId of topology.facility.hallIds) hallPowerMw[hallId] = 0;

  for (const r of Object.values(topology.racks)) {
    const tel = r.telemetry;
    rack[r.id] = { ...tel };
    facilityPowerKw += tel.powerKw;
    facilityHeatKw += tel.liquidHeatKw + tel.airHeatKw;
    hallPowerMw[r.hallId] = (hallPowerMw[r.hallId] ?? 0) + tel.powerKw / 1000;
    if (r.loadFactor > 0.2) activeRacks++;
  }

  // Cooling / electrical overhead: pump power + distribution losses (~7% of IT).
  let coolingKw = 0;
  for (const c of Object.values(topology.cdus)) {
    // pump electrical: up to ~11 kW per CDU at full speed (secondary pump)
    coolingKw += 11 * (c.pumpSpeedPct / 100);
  }
  const distributionLossKw = facilityPowerKw * 0.02;
  const totalFacilityKw = facilityPowerKw + coolingKw + distributionLossKw;

  const cdu: Record<string, CduFrame> = {};
  for (const c of Object.values(topology.cdus)) {
    cdu[c.id] = {
      secondarySupplyTempC: c.secondarySupplyTempC,
      secondaryReturnTempC: c.secondaryReturnTempC,
      primarySupplyTempC: c.primarySupplyTempC,
      primaryReturnTempC: c.primaryReturnTempC,
      secondaryFlowLpm: c.secondaryFlowLpm,
      secondaryDpPsid: c.secondaryDpPsid,
      pumpSpeedPct: c.pumpSpeedPct,
      capacityUsedKw: c.capacityUsedKw,
      degraded: c.degraded,
      filterDpPsid: c.filterDpPsid,
    };
  }

  return {
    t,
    facilityPowerMw: totalFacilityKw / 1000,
    facilityHeatMw: facilityHeatKw / 1000,
    activeRacks,
    hallPowerMw,
    rack,
    cdu,
    waterPlant: { ...topology.facility.waterPlant },
    ambient: { ...topology.facility.ambient },
    alarms: alarms.filter((a) => a.active),
  };
}

/** Ring-buffer history store for scalar time series. */
export function makeHistory(): {
  push: (f: TelemetryFrame) => void;
  get: () => HistorySeries;
} {
  const series: HistorySeries = { facilityPowerMw: [], facilityHeatMw: [], activeRacks: [], t: [] };
  const trim = (arr: number[]) => {
    if (arr.length > MAX_SAMPLES) arr.splice(0, arr.length - MAX_SAMPLES);
  };
  return {
    push(f: TelemetryFrame) {
      series.facilityPowerMw.push(f.facilityPowerMw);
      series.facilityHeatMw.push(f.facilityHeatMw);
      series.activeRacks.push(f.activeRacks);
      series.t.push(f.t);
      trim(series.facilityPowerMw);
      trim(series.facilityHeatMw);
      trim(series.activeRacks);
      trim(series.t);
    },
    get() {
      return {
        facilityPowerMw: [...series.facilityPowerMw],
        facilityHeatMw: [...series.facilityHeatMw],
        activeRacks: [...series.activeRacks],
        t: [...series.t],
      };
    },
  };
}
