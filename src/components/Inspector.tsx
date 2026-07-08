import { useStore } from '../state/store';
import type { NodeKind } from '../types/index';

// ── Helpers ────────────────────────────────────────────────────────────────

function statusColor(s: string): string {
  if (s === 'warning' || s === 'degraded') return 'text-warn';
  if (s === 'fault') return 'text-fault';
  return 'text-ok';
}

function statusBg(s: string): string {
  if (s === 'warning' || s === 'degraded') return 'bg-warn/10 text-warn';
  if (s === 'fault') return 'bg-fault/10 text-fault';
  return 'bg-ok/10 text-ok';
}

function Row({ label, value, unit }: { label: string; value: string | number; unit?: string }) {
  return (
    <div className="flex items-baseline justify-between py-0.5">
      <span className="text-slate-500">{label}</span>
      <span className="font-medium text-slate-800">
        {value}
        {unit && <span className="ml-0.5 text-slate-400">{unit}</span>}
      </span>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-3">
      <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{title}</div>
      <div className="text-xs">{children}</div>
    </div>
  );
}

function ClickableNode({ kind, id, label }: { kind: NodeKind; id: string; label: string }) {
  const select = useStore((s) => s.select);
  return (
    <button
      onClick={() => select(kind, id)}
      className="block w-full truncate rounded px-1.5 py-0.5 text-left text-xs text-brand hover:bg-slate-100"
    >
      {label}
    </button>
  );
}

// ── Per-kind panels ────────────────────────────────────────────────────────

function RackInspector({ id }: { id: string }) {
  const topology = useStore((s) => s.topology);
  const frame = useStore((s) => s.frame);
  const select = useStore((s) => s.select);

  if (!topology) return null;
  const rack = topology.racks[id];
  if (!rack) return null;
  const tel = frame?.rack[id] ?? rack.telemetry;

  // Upstream electrical: find power_shelf whose feedRackIds includes this rack
  const electricalNodes = Object.values(topology.electrical);
  const shelf = electricalNodes.find(
    (n) => n.kind === 'power_shelf' && n.feedRackIds?.includes(id)
  );
  const electricalPath: { kind: NodeKind; id: string; name: string }[] = [];
  if (shelf) {
    let cur: typeof shelf | undefined = shelf;
    while (cur) {
      electricalPath.push({ kind: cur.kind as NodeKind, id: cur.id, name: cur.name });
      cur = cur.parentId ? topology.electrical[cur.parentId] : undefined;
    }
  }
  electricalPath.reverse(); // utility first

  // Downstream heat path: rack → SU's CDU → primary loop → water plant
  const su = topology.sus[rack.suId];
  const cdu = su ? topology.cdus[su.cduId] : null;

  const throttleStatus =
    tel.throttleMarginC < 5 ? 'fault' : tel.throttleMarginC < 15 ? 'warning' : 'normal';

  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-display text-sm font-bold text-slate-900">{id}</span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${statusBg(rack.status)}`}>
          {rack.status}
        </span>
      </div>

      <Section title="Power">
        <Row label="Draw" value={tel.powerKw.toFixed(1)} unit="kW" />
        <Row label="Liquid heat" value={tel.liquidHeatKw.toFixed(1)} unit="kW" />
        <Row label="Air heat" value={tel.airHeatKw.toFixed(1)} unit="kW" />
      </Section>

      <Section title="Cooling">
        <Row label="Coolant in" value={tel.coolantInC.toFixed(1)} unit="°C" />
        <Row label="Coolant out" value={tel.coolantOutC.toFixed(1)} unit="°C" />
        <Row label="Branch flow" value={tel.branchFlowLpm.toFixed(1)} unit="L/min" />
        <Row label="Branch ΔP" value={tel.branchDpKpa.toFixed(1)} unit="kPa" />
        <Row label="Hottest junction" value={tel.hottestJunctionC.toFixed(1)} unit="°C" />
        <div className="flex items-baseline justify-between py-0.5">
          <span className="text-slate-500">Throttle margin</span>
          <span className={`font-medium ${statusColor(throttleStatus)}`}>
            {tel.throttleMarginC.toFixed(1)}
            <span className="ml-0.5 text-slate-400">°C</span>
          </span>
        </div>
      </Section>

      {electricalPath.length > 0 && (
        <Section title="Upstream electrical">
          {electricalPath.map((n) => (
            <ClickableNode key={n.id} kind={n.kind} id={n.id} label={`${n.kind} — ${n.name}`} />
          ))}
        </Section>
      )}

      <Section title="Downstream heat path">
        <div className="text-slate-600">
          {rack.id}
          {su && (
            <>
              {' → '}
              <button
                onClick={() => select('su', su.id)}
                className="text-brand hover:underline"
              >
                {su.id}
              </button>
            </>
          )}
          {cdu && (
            <>
              {' → CDU '}
              <button
                onClick={() => select('cdu', cdu.id)}
                className="text-brand hover:underline"
              >
                {cdu.id}
              </button>
            </>
          )}
          {' → Primary loop → Water plant'}
        </div>
      </Section>
    </>
  );
}

function CduInspector({ id }: { id: string }) {
  const topology = useStore((s) => s.topology);
  const frame = useStore((s) => s.frame);

  if (!topology) return null;
  const cdu = topology.cdus[id];
  if (!cdu) return null;
  const ft = frame?.cdu[id];

  const secondarySupply = ft?.secondarySupplyTempC ?? cdu.secondarySupplyTempC;
  const secondaryReturn = ft?.secondaryReturnTempC ?? cdu.secondaryReturnTempC;
  const primarySupply = ft?.primarySupplyTempC ?? cdu.primarySupplyTempC;
  const primaryReturn = ft?.primaryReturnTempC ?? cdu.primaryReturnTempC;
  const secFlow = ft?.secondaryFlowLpm ?? cdu.secondaryFlowLpm;
  const secDp = ft?.secondaryDpPsid ?? cdu.secondaryDpPsid;
  const pumpSpeed = ft?.pumpSpeedPct ?? cdu.pumpSpeedPct;
  const capUsed = ft?.capacityUsedKw ?? cdu.capacityUsedKw;
  const filterDp = ft?.filterDpPsid ?? cdu.filterDpPsid;

  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-display text-sm font-bold text-slate-900">{id}</span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${statusBg(cdu.status)}`}>
          {cdu.status}
        </span>
      </div>

      <Section title="Setpoint">
        <Row label="Supply setpoint" value={cdu.supplyTempSetpointC.toFixed(1)} unit="°C" />
        <Row label="Control mode" value={cdu.controlMode} />
      </Section>

      <Section title="Temperatures">
        <Row label="2° supply" value={secondarySupply.toFixed(1)} unit="°C" />
        <Row label="2° return" value={secondaryReturn.toFixed(1)} unit="°C" />
        <Row label="1° supply" value={primarySupply.toFixed(1)} unit="°C" />
        <Row label="1° return" value={primaryReturn.toFixed(1)} unit="°C" />
      </Section>

      <Section title="Hydraulics">
        <Row label="2° flow" value={secFlow.toFixed(1)} unit="L/min" />
        <Row label="2° ΔP" value={secDp.toFixed(2)} unit="psid" />
        <Row label="Pump speed" value={pumpSpeed.toFixed(0)} unit="%" />
        <Row label="Pump state" value={cdu.pumpState} />
        <Row label="Backup pump" value={cdu.backupPumpState} />
      </Section>

      <Section title="Capacity">
        <Row label="Used" value={capUsed.toFixed(1)} unit="kW" />
        <Row label="Rated" value={cdu.capacityKw.toFixed(0)} unit="kW" />
        <Row label="Degraded" value={cdu.degraded ? 'Yes' : 'No'} />
      </Section>

      <Section title="Chemistry">
        <Row label="pH" value={cdu.chemistry.pH.toFixed(2)} />
        <Row label="Conductivity" value={cdu.chemistry.conductivityUScm.toFixed(0)} unit="μS/cm" />
        <Row label="Turbidity" value={cdu.chemistry.turbidityNtu.toFixed(2)} unit="NTU" />
      </Section>

      <Section title="Filter / Leak">
        <Row label="Filter ΔP" value={filterDp.toFixed(2)} unit="psid" />
        <Row label="Filter clog" value={cdu.filterClogPct.toFixed(0)} unit="%" />
        <div className="flex items-baseline justify-between py-0.5">
          <span className="text-slate-500">Leak detected</span>
          <span className={`font-medium ${cdu.leakDetected ? 'text-fault' : 'text-ok'}`}>
            {cdu.leakDetected ? 'YES' : 'No'}
          </span>
        </div>
      </Section>

      <Section title="Comms">
        <Row label="Modbus addr" value={cdu.modbusAddress} />
        <div className="flex items-baseline justify-between py-0.5">
          <span className="text-slate-500">Modbus</span>
          <span className={`font-medium ${cdu.modbusOnline ? 'text-ok' : 'text-fault'}`}>
            {cdu.modbusOnline ? 'Online' : 'Offline'}
          </span>
        </div>
        <div className="flex items-baseline justify-between py-0.5">
          <span className="text-slate-500">SNMP</span>
          <span className={`font-medium ${cdu.snmpOnline ? 'text-ok' : 'text-fault'}`}>
            {cdu.snmpOnline ? 'Online' : 'Offline'}
          </span>
        </div>
      </Section>
    </>
  );
}

function HallInspector({ id }: { id: string }) {
  const topology = useStore((s) => s.topology);
  const frame = useStore((s) => s.frame);

  if (!topology) return null;
  const hall = topology.halls[id];
  if (!hall) return null;

  const liveMw = frame?.hallPowerMw[id] ?? 0;
  const alarms = (frame?.alarms ?? []).filter(
    (a) =>
      a.active &&
      Object.values(topology.racks).some(
        (r) => r.hallId === id && r.id === a.equipmentId
      )
  );

  const activeRacks = hall.suIds.flatMap((sid) =>
    (topology.sus[sid]?.rackIds ?? []).filter(
      (rid) => (frame?.rack[rid]?.powerKw ?? 0) > 5
    )
  ).length;

  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-display text-sm font-bold text-slate-900">{hall.name}</span>
      </div>

      <Section title="Power">
        <Row label="IT rated" value={hall.itPowerMw.toFixed(1)} unit="MW" />
        <Row label="Live draw" value={liveMw.toFixed(2)} unit="MW" />
      </Section>

      <Section title="Topology">
        <Row label="SUs" value={hall.suIds.length} />
        <Row label="Active racks" value={activeRacks} />
        {hall.suIds.map((sid) => (
          <ClickableNode key={sid} kind="su" id={sid} label={sid} />
        ))}
      </Section>

      {alarms.length > 0 && (
        <Section title="Alarms in hall">
          {alarms.slice(0, 8).map((a) => (
            <div key={a.id} className="truncate text-fault text-xs py-0.5">
              {a.type} — {a.equipmentId}
            </div>
          ))}
        </Section>
      )}
    </>
  );
}

function SuInspector({ id }: { id: string }) {
  const topology = useStore((s) => s.topology);
  const frame = useStore((s) => s.frame);

  if (!topology) return null;
  const su = topology.sus[id];
  if (!su) return null;
  const cdu = topology.cdus[su.cduId];
  const ft = frame?.cdu[su.cduId];

  const totalFlow = ft?.secondaryFlowLpm ?? cdu?.secondaryFlowLpm ?? 0;

  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-display text-sm font-bold text-slate-900">{id}</span>
      </div>

      <Section title="Overview">
        <Row label="Rack count" value={su.rackCount} />
        <Row label="Nominal power" value={(su.nominalPowerKw / 1000).toFixed(2)} unit="MW" />
        <Row label="Cons. flow" value={su.conservativeFlowLpm.toFixed(0)} unit="L/min" />
        <Row label="LiqOnly flow" value={su.liquidOnlyFlowLpm.toFixed(0)} unit="L/min" />
        <Row label="Live flow" value={totalFlow.toFixed(0)} unit="L/min" />
      </Section>

      <Section title="CDU">
        {cdu && (
          <ClickableNode kind="cdu" id={cdu.id} label={`${cdu.id} — ${cdu.type}`} />
        )}
      </Section>

      <Section title="Racks">
        {su.rackIds.map((rid) => (
          <ClickableNode key={rid} kind="rack" id={rid} label={rid} />
        ))}
      </Section>
    </>
  );
}

function ElectricalInspector({ id }: { id: string }) {
  const topology = useStore((s) => s.topology);

  if (!topology) return null;
  const node = topology.electrical[id];
  if (!node) return null;

  const parent = node.parentId ? topology.electrical[node.parentId] : null;
  const children = node.childIds.map((cid) => topology.electrical[cid]).filter(Boolean);

  return (
    <>
      <div className="mb-2 flex items-center justify-between">
        <span className="font-display text-sm font-bold text-slate-900 truncate">{node.name}</span>
        <span className={`ml-1 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${statusBg(node.status)}`}>
          {node.status}
        </span>
      </div>

      <Section title="Electrical">
        <Row label="Voltage" value={(node.voltageV / 1000).toFixed(1)} unit="kV" />
        <Row label="Power" value={node.powerKw.toFixed(1)} unit="kW" />
        <Row label="Utilization" value={node.utilizationPct.toFixed(1)} unit="%" />
        <Row label="Breaker rating" value={node.breakerRatingA.toFixed(0)} unit="A" />
      </Section>

      {parent && (
        <Section title="Upstream">
          <ClickableNode kind={parent.kind as NodeKind} id={parent.id} label={parent.name} />
        </Section>
      )}

      {children.length > 0 && (
        <Section title="Downstream">
          {children.map((c) => (
            <ClickableNode key={c.id} kind={c.kind as NodeKind} id={c.id} label={c.name} />
          ))}
        </Section>
      )}
    </>
  );
}

function GpuTrayInspector({ kind, id }: { kind: 'gpu' | 'tray'; id: string }) {
  const topology = useStore((s) => s.topology);
  const frame = useStore((s) => s.frame);

  if (!topology) return null;

  if (kind === 'tray') {
    const tray = topology.trays[id];
    if (!tray) return null;
    const rack = topology.racks[tray.rackId];
    const rackTel = frame?.rack[tray.rackId];
    const gpuCount = tray.gpuCount;
    const approxPowerKw = rackTel ? (rackTel.powerKw / (rack?.trayIds.length || 1)) : tray.powerKw;

    return (
      <>
        <div className="mb-2">
          <span className="font-display text-sm font-bold text-slate-900">{id}</span>
          <div className="text-[10px] text-slate-400 mt-0.5">Approximate — derived from rack telemetry</div>
        </div>
        <Section title="Tray">
          <Row label="GPU count" value={gpuCount} />
          <Row label="CPU count" value={tray.cpuCount} />
          <Row label="Approx power" value={approxPowerKw.toFixed(1)} unit="kW" />
          <Row label="Coolant in" value={tray.coolantInC.toFixed(1)} unit="°C" />
          <Row label="Coolant out" value={tray.coolantOutC.toFixed(1)} unit="°C" />
        </Section>
        {rack && (
          <Section title="Parent rack">
            <ClickableNode kind="rack" id={rack.id} label={rack.id} />
          </Section>
        )}
      </>
    );
  }

  // GPU
  const gpu = topology.gpus[id];
  if (!gpu) return null;
  const tray = topology.trays[gpu.trayId];
  const rack = tray ? topology.racks[tray.rackId] : null;
  const rackTel = rack ? frame?.rack[rack.id] : null;
  const approxPowerW = rackTel
    ? (rackTel.powerKw * 1000) / ((rack?.gpuCount || 1))
    : gpu.powerW;

  return (
    <>
      <div className="mb-2">
        <span className="font-display text-sm font-bold text-slate-900">{id}</span>
        <div className="text-[10px] text-slate-400 mt-0.5">Approximate — derived from rack telemetry</div>
      </div>
      <Section title="GPU">
        <Row label="Approx power" value={(approxPowerW / 1000).toFixed(2)} unit="kW" />
        <Row label="Junction est." value={gpu.junctionTempC.toFixed(1)} unit="°C" />
        <Row label="Throttle margin" value={gpu.throttleMarginC.toFixed(1)} unit="°C" />
        <Row label="Component" value={gpu.component} />
      </Section>
      {tray && (
        <Section title="Parent tray">
          <ClickableNode kind="tray" id={tray.id} label={tray.id} />
        </Section>
      )}
    </>
  );
}

// ── Main Inspector export ──────────────────────────────────────────────────

export function Inspector() {
  const selection = useStore((s) => s.selection);

  if (!selection) {
    return (
      <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-400">
        Select any object to inspect
      </div>
    );
  }

  const { kind, id } = selection;

  return (
    <div className="overflow-y-auto px-3 py-3 text-xs">
      {kind === 'rack' && <RackInspector id={id} />}
      {kind === 'cdu' && <CduInspector id={id} />}
      {kind === 'hall' && <HallInspector id={id} />}
      {kind === 'su' && <SuInspector id={id} />}
      {(kind === 'gpu' || kind === 'tray') && <GpuTrayInspector kind={kind as 'gpu' | 'tray'} id={id} />}
      {(kind === 'utility' || kind === 'substation' || kind === 'mv_switchgear' ||
        kind === 'transformer' || kind === 'lv_switchboard' || kind === 'busway' ||
        kind === 'power_shelf') && <ElectricalInspector id={id} />}
      {kind === 'facility' && (
        <div className="text-slate-500">Facility selected — drill into a hall to inspect.</div>
      )}
    </div>
  );
}
