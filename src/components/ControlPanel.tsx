/**
 * ControlPanel — 3-layer controls view
 *
 * Layer 1: Workload Scheduler
 * Layer 2: Supervisory BMS
 * Layer 3: Local Controllers (selected CDU or first CDU)
 */

import { useState } from 'react';
import { useStore } from '../state/store';
import type { WorkloadProfile, ControlMode } from '../types/index';

// ── Helpers ──────────────────────────────────────────────────────────────────

function Row({ label, value, unit, valueClass }: { label: string; value: string | number; unit?: string; valueClass?: string }) {
  return (
    <div className="flex items-baseline justify-between py-0.5">
      <span className="text-slate-500">{label}</span>
      <span className={`font-medium ${valueClass ?? 'text-slate-800'}`}>
        {value}
        {unit && <span className="ml-0.5 text-slate-400">{unit}</span>}
      </span>
    </div>
  );
}

function LayerHeader({ num, label, sublabel }: { num: number; label: string; sublabel: string }) {
  return (
    <div className="mb-3 flex items-baseline gap-2">
      <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white">
        {num}
      </div>
      <div>
        <div className="text-xs font-bold text-slate-900">{label}</div>
        <div className="text-[10px] text-slate-400">{sublabel}</div>
      </div>
    </div>
  );
}

const WORKLOAD_PROFILES: { id: WorkloadProfile; label: string; short: string }[] = [
  { id: 'idle',             label: 'Idle',              short: 'idle' },
  { id: 'burn_in',          label: 'Burn-in',           short: 'burn' },
  { id: 'inference',        label: 'Inference',         short: 'inf' },
  { id: 'fine_tuning',      label: 'Fine-tuning',       short: 'ft' },
  { id: 'rlhf',             label: 'RLHF',              short: 'rlhf' },
  { id: 'moe',              label: 'MoE',               short: 'moe' },
  { id: 'checkpoint',       label: 'Checkpoint',        short: 'ckpt' },
  { id: 'dense_pretraining',label: 'Dense Pre-training', short: 'dense' },
];

const CONTROL_MODES: { id: ControlMode; label: string }[] = [
  { id: 'constant_dp',          label: 'Constant ΔP' },
  { id: 'constant_flow',        label: 'Constant Flow' },
  { id: 'constant_pump_speed',  label: 'Constant Speed' },
];

// ── Layer 1: Workload Scheduler ───────────────────────────────────────────────

function WorkloadScheduler() {
  const topology = useStore((s) => s.topology);
  const frame = useStore((s) => s.frame);
  const setAllWorkloads = useStore((s) => s.setAllWorkloads);

  if (!topology) return null;

  // Derive utilization from latest frame or topology fallback
  const hallCount = Object.keys(topology.halls).length;
  const suCount = Object.keys(topology.sus).length;
  const rackCount = Object.keys(topology.racks).length;

  const facilityPower = frame?.facilityPowerMw ?? 0;
  const facilityNominal = topology.facility.targetItPowerMw;
  const utilizationPct = facilityNominal > 0 ? (facilityPower / facilityNominal) * 100 : 0;

  // Active workload: most common workload across racks
  const workloadCounts: Record<string, number> = {};
  for (const rack of Object.values(topology.racks)) {
    workloadCounts[rack.workload] = (workloadCounts[rack.workload] ?? 0) + 1;
  }
  const activeWorkload = (Object.entries(workloadCounts).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'idle') as WorkloadProfile;

  // Load-shed indicator: any CDU degraded
  const anyCduDegraded = frame
    ? Object.values(frame.cdu).some((c) => c.degraded)
    : Object.values(topology.cdus).some((c) => c.degraded);

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <LayerHeader num={1} label="Workload Scheduler" sublabel="HPC job orchestration layer" />

      <div className="mb-3 grid grid-cols-3 gap-2 text-xs">
        <div className="rounded bg-slate-50 p-2 text-center">
          <div className="font-bold text-slate-900">{hallCount}</div>
          <div className="text-slate-400">Halls</div>
        </div>
        <div className="rounded bg-slate-50 p-2 text-center">
          <div className="font-bold text-slate-900">{suCount}</div>
          <div className="text-slate-400">SUs</div>
        </div>
        <div className="rounded bg-slate-50 p-2 text-center">
          <div className="font-bold text-slate-900">{rackCount}</div>
          <div className="text-slate-400">Racks</div>
        </div>
      </div>

      <div className="mb-3 text-xs">
        <div className="mb-1 flex justify-between text-[10px] text-slate-500">
          <span>Facility utilization</span>
          <span className="font-semibold text-slate-700">{utilizationPct.toFixed(1)}%</span>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className={`h-full rounded-full transition-all duration-500 ${utilizationPct > 90 ? 'bg-fault' : utilizationPct > 70 ? 'bg-warn' : 'bg-ok'}`}
            style={{ width: `${Math.min(100, utilizationPct).toFixed(1)}%` }}
          />
        </div>
        <div className="mt-0.5 text-[10px] text-slate-400">
          {facilityPower.toFixed(1)} MW draw / {facilityNominal} MW nominal
        </div>
      </div>

      <Row label="Active workload" value={activeWorkload} />

      <div className="mt-3">
        <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Set all-rack workload
        </div>
        <div className="flex flex-wrap gap-1">
          {WORKLOAD_PROFILES.map((p) => (
            <button
              key={p.id}
              onClick={() => setAllWorkloads(p.id)}
              className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                activeWorkload === p.id
                  ? 'bg-brand text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-brand/10 hover:text-brand'
              }`}
            >
              {p.short}
            </button>
          ))}
        </div>
      </div>

      {anyCduDegraded && (
        <div className="mt-3 flex items-center gap-1.5 rounded-md bg-fault/10 px-3 py-1.5 text-xs font-semibold text-fault">
          <span className="h-2 w-2 rounded-full bg-fault" />
          Load-shed active — CDU degraded
        </div>
      )}
    </div>
  );
}

// ── Layer 2: Supervisory BMS ──────────────────────────────────────────────────

function SupervisoryBMS() {
  const topology = useStore((s) => s.topology);
  const frame = useStore((s) => s.frame);

  if (!topology) return null;

  // Global setpoint: from first CDU
  const firstCdu = Object.values(topology.cdus)[0];
  const globalSetpoint = firstCdu?.supplyTempSetpointC ?? 40;

  // Alarm summary by severity
  const activeAlarms = frame?.alarms.filter((a) => a.active && !a.acknowledged) ?? [];
  const criticalCount = activeAlarms.filter((a) => a.severity === 'critical').length;
  const warningCount = activeAlarms.filter((a) => a.severity === 'warning').length;
  const infoCount = activeAlarms.filter((a) => a.severity === 'info').length;

  // Recent alarms (last 6 active)
  const recentAlarms = activeAlarms.slice(-6).reverse();

  // Energy / efficiency
  const facilityPower = frame?.facilityPowerMw ?? 0;
  const itPowerMw = frame
    ? Object.values(frame.rack).reduce((a, r) => a + r.powerKw, 0) / 1000
    : 0;
  const coolingOverheadPct = itPowerMw > 0 ? ((facilityPower - itPowerMw) / itPowerMw) * 100 : 0;

  // Failover state: any CDU with degraded flag
  const degradedCdus = Object.values(topology.cdus).filter((c) => c.degraded);
  const failoverLine = degradedCdus.length > 0
    ? `${degradedCdus.length} CDU${degradedCdus.length > 1 ? 's' : ''} degraded — BMS failover active`
    : 'All CDUs nominal — no failover';

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <LayerHeader num={2} label="Supervisory BMS" sublabel="Building management system — global coordination" />

      <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded bg-slate-50 p-2">
          <div className="text-[10px] text-slate-400">Global setpoint</div>
          <div className="font-bold text-slate-900">{globalSetpoint.toFixed(1)} °C</div>
        </div>
        <div className="rounded bg-slate-50 p-2">
          <div className="text-[10px] text-slate-400">Facility power</div>
          <div className="font-bold text-slate-900">{facilityPower.toFixed(2)} MW</div>
        </div>
        <div className="rounded bg-slate-50 p-2">
          <div className="text-[10px] text-slate-400">IT power</div>
          <div className="font-bold text-slate-900">{itPowerMw.toFixed(2)} MW</div>
        </div>
        <div className="rounded bg-slate-50 p-2">
          <div className="text-[10px] text-slate-400">Cooling overhead</div>
          <div className={`font-bold ${coolingOverheadPct > 15 ? 'text-warn' : 'text-slate-900'}`}>
            {coolingOverheadPct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Alarm summary */}
      <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Alarm summary</div>
      <div className="mb-3 flex gap-2 text-xs">
        <span className={`flex items-center gap-1 rounded px-2 py-0.5 ${criticalCount > 0 ? 'bg-fault/10 text-fault font-bold' : 'bg-slate-50 text-slate-400'}`}>
          <span className="font-semibold">{criticalCount}</span> critical
        </span>
        <span className={`flex items-center gap-1 rounded px-2 py-0.5 ${warningCount > 0 ? 'bg-warn/10 text-warn font-bold' : 'bg-slate-50 text-slate-400'}`}>
          <span className="font-semibold">{warningCount}</span> warning
        </span>
        <span className="flex items-center gap-1 rounded bg-slate-50 px-2 py-0.5 text-slate-400">
          <span className="font-semibold">{infoCount}</span> info
        </span>
      </div>

      {/* Recent event log */}
      {recentAlarms.length > 0 && (
        <>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Recent events</div>
          <div className="mb-3 space-y-0.5 rounded-md bg-slate-50 p-2">
            {recentAlarms.map((a) => (
              <div key={a.id} className="flex items-baseline gap-1.5 text-[10px]">
                <span className={`shrink-0 font-semibold ${a.severity === 'critical' ? 'text-fault' : a.severity === 'warning' ? 'text-warn' : 'text-slate-400'}`}>
                  {a.severity === 'critical' ? '●' : a.severity === 'warning' ? '▲' : '○'}
                </span>
                <span className="truncate text-slate-700">{a.type} — {a.equipmentId}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Failover state */}
      <div className={`rounded-md px-3 py-1.5 text-[10px] font-semibold ${degradedCdus.length > 0 ? 'bg-warn/10 text-warn' : 'bg-ok/10 text-ok'}`}>
        {failoverLine}
      </div>
    </div>
  );
}

// ── Layer 3: Local Controllers ────────────────────────────────────────────────

function LocalControllers() {
  const topology = useStore((s) => s.topology);
  const frame = useStore((s) => s.frame);
  const selection = useStore((s) => s.selection);
  const setSetpoint = useStore((s) => s.setSetpoint);
  const setControlMode = useStore((s) => s.setControlMode);

  // Manual/auto toggle is cosmetic local state
  const [manualMode, setManualMode] = useState(false);
  const [draftSetpoint, setDraftSetpoint] = useState<string | null>(null);

  if (!topology) return null;

  // Determine which CDU to show
  const cduIds = Object.keys(topology.cdus);
  const selectedCduId =
    selection?.kind === 'cdu' && topology.cdus[selection.id]
      ? selection.id
      : cduIds[0];

  if (!selectedCduId) return <div className="text-xs text-slate-400">No CDU available</div>;

  const cdu = topology.cdus[selectedCduId];
  const ft = frame?.cdu[selectedCduId];

  const secondarySupply = ft?.secondarySupplyTempC ?? cdu.secondarySupplyTempC;
  const pumpSpeed = ft?.pumpSpeedPct ?? cdu.pumpSpeedPct;
  const setpointC = cdu.supplyTempSetpointC;

  // Derived actuator values
  // Valve position: approximate from inverse of pump speed vs setpoint error
  const controlError = setpointC - secondarySupply;
  // Valve position proxy: 50% at no error, open more if too hot, close if too cold
  const valvePositionPct = Math.min(100, Math.max(0, 50 - controlError * 5));

  // Pump state color
  const pumpStateColor = (s: string) => {
    if (s === 'fault') return 'text-fault';
    if (s === 'degraded' || s === 'warning') return 'text-warn';
    return 'text-ok';
  };

  // Setpoint gauge: show secondary supply vs setpoint as a bar
  const setpointMin = 20;
  const setpointMax = 50;
  const setpointPct = Math.min(100, Math.max(0, ((secondarySupply - setpointMin) / (setpointMax - setpointMin)) * 100));
  const setpointRefPct = Math.min(100, Math.max(0, ((setpointC - setpointMin) / (setpointMax - setpointMin)) * 100));

  function commitSetpoint() {
    if (draftSetpoint === null) return;
    const val = parseFloat(draftSetpoint);
    if (!isNaN(val) && val >= 20 && val <= 50) {
      setSetpoint(selectedCduId, val);
    }
    setDraftSetpoint(null);
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <LayerHeader num={3} label="Local Controllers" sublabel={`${selectedCduId} — ${selection?.kind === 'cdu' ? 'selected' : 'first CDU'}`} />

      {/* Manual / Auto toggle */}
      <div className="mb-3 flex items-center justify-between text-xs">
        <span className="text-slate-500">Controller mode</span>
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
          <button
            onClick={() => setManualMode(false)}
            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${!manualMode ? 'bg-white text-brand shadow-sm' : 'text-slate-500'}`}
          >
            Auto
          </button>
          <button
            onClick={() => setManualMode(true)}
            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold transition-colors ${manualMode ? 'bg-white text-brand shadow-sm' : 'text-slate-500'}`}
          >
            Manual
          </button>
        </div>
      </div>

      {/* Control mode selector */}
      <div className="mb-3">
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Control algorithm</div>
        <div className="flex flex-col gap-1">
          {CONTROL_MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => setControlMode(selectedCduId, m.id)}
              className={`rounded px-2 py-1 text-left text-[10px] font-semibold transition-colors ${
                cdu.controlMode === m.id
                  ? 'bg-brand/10 text-brand'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Setpoint control */}
      <div className="mb-3">
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Supply setpoint</div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={20}
            max={50}
            step={0.5}
            value={draftSetpoint ?? setpointC.toFixed(1)}
            onChange={(e) => setDraftSetpoint(e.target.value)}
            onBlur={commitSetpoint}
            onKeyDown={(e) => e.key === 'Enter' && commitSetpoint()}
            className="w-20 rounded border border-slate-200 px-2 py-1 text-center text-xs font-bold text-slate-900 focus:border-brand focus:outline-none"
          />
          <span className="text-xs text-slate-400">°C</span>
        </div>
      </div>

      {/* Setpoint vs actual gauge */}
      <div className="mb-3">
        <div className="mb-1 flex justify-between text-[10px] text-slate-500">
          <span>2° supply vs setpoint</span>
          <span className={`font-semibold ${Math.abs(controlError) > 2 ? 'text-fault' : Math.abs(controlError) > 1 ? 'text-warn' : 'text-ok'}`}>
            {secondarySupply.toFixed(1)} / {setpointC.toFixed(1)} °C
          </span>
        </div>
        <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-100">
          {/* Actual supply temp bar */}
          <div
            className={`absolute left-0 top-0 h-full rounded-full transition-all duration-300 ${
              secondarySupply > setpointC + 2 ? 'bg-fault' : secondarySupply > setpointC + 1 ? 'bg-warn' : 'bg-brand/70'
            }`}
            style={{ width: `${setpointPct.toFixed(1)}%` }}
          />
          {/* Setpoint reference line */}
          <div
            className="absolute top-0 h-full w-0.5 bg-brand"
            style={{ left: `${setpointRefPct.toFixed(1)}%` }}
          />
        </div>
        <div className="mt-0.5 flex justify-between text-[10px] text-slate-400">
          <span>{setpointMin}°C</span>
          <span className={`font-semibold ${controlError > 0 ? 'text-cold' : controlError < 0 ? 'text-hot' : 'text-ok'}`}>
            err {controlError > 0 ? '+' : ''}{controlError.toFixed(2)}°C
          </span>
          <span>{setpointMax}°C</span>
        </div>
      </div>

      {/* Actuator outputs */}
      <div className="mb-3 grid grid-cols-2 gap-2 text-xs">
        <div className="rounded bg-slate-50 p-2">
          <div className="text-[10px] text-slate-400">Pump speed</div>
          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-brand transition-all duration-300" style={{ width: `${pumpSpeed.toFixed(0)}%` }} />
          </div>
          <div className="mt-0.5 text-right text-[10px] font-semibold text-slate-700">{pumpSpeed.toFixed(0)}%</div>
        </div>
        <div className="rounded bg-slate-50 p-2">
          <div className="text-[10px] text-slate-400">Valve position</div>
          <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-cold transition-all duration-300" style={{ width: `${valvePositionPct.toFixed(0)}%` }} />
          </div>
          <div className="mt-0.5 text-right text-[10px] font-semibold text-slate-700">{valvePositionPct.toFixed(0)}%</div>
        </div>
      </div>

      {/* Pump FSM state */}
      <div className="mb-3 text-xs">
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">Pump FSM</div>
        <div className="flex gap-3">
          <div className="flex items-baseline gap-1">
            <span className="text-slate-500">Primary:</span>
            <span className={`font-semibold ${pumpStateColor(cdu.pumpState)}`}>{cdu.pumpState}</span>
          </div>
          <div className="flex items-baseline gap-1">
            <span className="text-slate-500">Backup:</span>
            <span className={`font-semibold ${pumpStateColor(cdu.backupPumpState)}`}>{cdu.backupPumpState}</span>
          </div>
        </div>
      </div>

      {/* Modbus + SNMP link status */}
      <div className="flex gap-3 text-xs">
        <div className="flex items-center gap-1">
          <span className={`h-2 w-2 rounded-full ${cdu.modbusOnline ? 'bg-ok' : 'bg-fault'}`} />
          <span className="text-[10px] text-slate-500">Modbus TCP</span>
          <span className={`text-[10px] font-semibold ${cdu.modbusOnline ? 'text-ok' : 'text-fault'}`}>
            {cdu.modbusOnline ? 'Online' : 'Offline'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <span className={`h-2 w-2 rounded-full ${cdu.snmpOnline ? 'bg-ok' : 'bg-fault'}`} />
          <span className="text-[10px] text-slate-500">SNMP</span>
          <span className={`text-[10px] font-semibold ${cdu.snmpOnline ? 'text-ok' : 'text-fault'}`}>
            {cdu.snmpOnline ? 'Online' : 'Offline'}
          </span>
        </div>
      </div>
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────────────────────

export function ControlPanel() {
  return (
    <div className="h-full overflow-y-auto bg-appbg p-4">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Controls — 3-Layer Architecture
        </div>
        <WorkloadScheduler />
        <SupervisoryBMS />
        <LocalControllers />
      </div>
    </div>
  );
}
