import { useStore } from '../state/store';
import type { Cdu } from '../types/index';

// ── Color helpers ──────────────────────────────────────────────────────────

const COLD_STROKE = '#2563EB';
const HOT_STROKE = '#EA580C';
const NEUTRAL_STROKE = '#94A3B8';
const OK_FILL = '#F0FDF4';
const WARN_FILL = '#FFFBEB';
const FAULT_FILL = '#FEF2F2';

function statusFill(s: string): string {
  if (s === 'fault') return FAULT_FILL;
  if (s === 'warning' || s === 'degraded') return WARN_FILL;
  return OK_FILL;
}
function statusStroke(s: string): string {
  if (s === 'fault') return '#DC2626';
  if (s === 'warning' || s === 'degraded') return '#D97706';
  return '#16A34A';
}

// ── Small SVG primitives ───────────────────────────────────────────────────

function Box({
  x, y, w, h, label, sub, fill = '#F8FAFC', stroke = NEUTRAL_STROKE, selected = false,
}: {
  x: number; y: number; w: number; h: number;
  label: string; sub?: string;
  fill?: string; stroke?: string; selected?: boolean;
}) {
  return (
    <g>
      <rect
        x={x} y={y} width={w} height={h} rx={5}
        fill={fill}
        stroke={selected ? '#0066FF' : stroke}
        strokeWidth={selected ? 2.5 : 1.5}
      />
      <text
        x={x + w / 2} y={y + (sub ? h / 2 - 3 : h / 2 + 4)}
        textAnchor="middle" fontSize={9} fontWeight={600} fill="#334155"
        style={{ fontFamily: 'Inter, sans-serif' }}
      >
        {label}
      </text>
      {sub && (
        <text
          x={x + w / 2} y={y + h / 2 + 10}
          textAnchor="middle" fontSize={8} fill="#64748B"
          style={{ fontFamily: 'Inter, sans-serif' }}
        >
          {sub}
        </text>
      )}
    </g>
  );
}

function Pipe({ x1, y1, x2, y2, color = COLD_STROKE, dashed = false }: {
  x1: number; y1: number; x2: number; y2: number;
  color?: string; dashed?: boolean;
}) {
  return (
    <line
      x1={x1} y1={y1} x2={x2} y2={y2}
      stroke={color}
      strokeWidth={3}
      strokeDasharray={dashed ? '5,3' : undefined}
      strokeLinecap="round"
    />
  );
}

function SensorDiamond({ x, y, label, value }: { x: number; y: number; label: string; value: string }) {
  const s = 8;
  return (
    <g>
      <polygon
        points={`${x},${y - s} ${x + s},${y} ${x},${y + s} ${x - s},${y}`}
        fill="#EFF6FF" stroke="#60A5FA" strokeWidth={1}
      />
      <text x={x} y={y - s - 4} textAnchor="middle" fontSize={8} fill="#3B82F6"
        style={{ fontFamily: 'Inter, sans-serif' }}>{label}</text>
      <text x={x} y={y + s + 10} textAnchor="middle" fontSize={8} fontWeight={600} fill="#1E40AF"
        style={{ fontFamily: 'Inter, sans-serif' }}>{value}</text>
    </g>
  );
}

function Circle({ x, y, r, label, fill, stroke }: {
  x: number; y: number; r: number; label: string; fill: string; stroke: string;
}) {
  return (
    <g>
      <circle cx={x} cy={y} r={r} fill={fill} stroke={stroke} strokeWidth={1.5} />
      <text x={x} y={y + 4} textAnchor="middle" fontSize={8} fontWeight={600} fill="#334155"
        style={{ fontFamily: 'Inter, sans-serif' }}>{label}</text>
    </g>
  );
}

// ── Main component ─────────────────────────────────────────────────────────

export function CoolingPID() {
  const topology = useStore((s) => s.topology);
  const frame = useStore((s) => s.frame);
  const selection = useStore((s) => s.selection);
  const select = useStore((s) => s.select);

  if (!topology) {
    return (
      <div className="flex h-full items-center justify-center text-slate-400 text-sm">
        Loading topology…
      </div>
    );
  }

  // Resolve which SU/CDU to show
  let cduId: string | null = null;
  let suId: string | null = null;

  if (selection?.kind === 'cdu') {
    cduId = selection.id;
    const cdu = topology.cdus[cduId];
    if (cdu) {
      const su = Object.values(topology.sus).find((s) => s.cduId === cduId);
      suId = su?.id ?? null;
    }
  } else if (selection?.kind === 'su') {
    suId = selection.id;
    cduId = topology.sus[suId]?.cduId ?? null;
  } else if (selection?.kind === 'rack') {
    suId = topology.racks[selection.id]?.suId ?? null;
    cduId = suId ? (topology.sus[suId]?.cduId ?? null) : null;
  } else {
    // Fall back to first SU
    const firstSu = Object.values(topology.sus)[0];
    suId = firstSu?.id ?? null;
    cduId = firstSu?.cduId ?? null;
  }

  const cdu: Cdu | null = cduId ? topology.cdus[cduId] : null;
  const su = suId ? topology.sus[suId] : null;
  const ft = cduId ? frame?.cdu[cduId] : null;
  const wp = frame?.waterPlant ?? topology.facility.waterPlant ?? null;

  if (!cdu || !suId) {
    return (
      <div className="flex h-full items-center justify-center text-slate-400 text-sm">
        No CDU/SU selected. Select a rack, SU, or CDU to view P&ID.
      </div>
    );
  }

  // Live values
  const secSupply = ft?.secondarySupplyTempC ?? cdu.secondarySupplyTempC;
  const secReturn = ft?.secondaryReturnTempC ?? cdu.secondaryReturnTempC;
  const primSupply = ft?.primarySupplyTempC ?? cdu.primarySupplyTempC;
  const primReturn = ft?.primaryReturnTempC ?? cdu.primaryReturnTempC;
  const secFlow = ft?.secondaryFlowLpm ?? cdu.secondaryFlowLpm;
  const secDp = ft?.secondaryDpPsid ?? cdu.secondaryDpPsid;
  const pumpSpeed = ft?.pumpSpeedPct ?? cdu.pumpSpeedPct;
  const capUsed = ft?.capacityUsedKw ?? cdu.capacityUsedKw;
  const filterDp = ft?.filterDpPsid ?? cdu.filterDpPsid;
  // Approx valve position from pump speed
  const valvePos = Math.round(pumpSpeed * 0.9);

  // Primary loop from water plant
  const primarySupplyC = wp?.primarySupplyC ?? primSupply;
  const primaryReturnC = wp?.primaryReturnC ?? primReturn;
  const wpPumpSpeed = wp?.primaryPumpSpeedPct ?? 60;

  const SVG_W = 800;
  const SVG_H = 520;

  // ── Layout key positions ────────────────────────────────────────────────
  // Secondary loop (top): CDU HX → pump → filter → supply header → racks → return header → back to HX
  // Primary loop (bottom): CDU HX → primary loop → dry cooler → back

  const CDU_X = 80;
  const CDU_Y = 180;
  const CDU_W = 100;
  const CDU_H = 120;

  const PUMP_X = 240;
  const PUMP_Y = 190;
  const PUMP_R = 22;

  const FILTER_X = 320;
  const FILTER_Y = 185;
  const FILTER_W = 50;
  const FILTER_H = 30;

  const SUPPLY_HDR_X = 400;
  const SUPPLY_HDR_Y = 185;
  const SUPPLY_HDR_W = 10;
  const SUPPLY_HDR_H = 110;

  // Rack branches (3 shown for clarity)
  const RACK_COUNT = Math.min(su?.rackCount ?? 3, 5);
  const RACK_START_Y = 195;
  const RACK_W = 60;
  const RACK_H = 26;
  const RACK_SPACING = 22;
  const RACK_X = 450;

  const RETURN_HDR_X = 560;
  const RETURN_HDR_Y = SUPPLY_HDR_Y;
  const RETURN_HDR_W = 10;
  const RETURN_HDR_H = SUPPLY_HDR_H;

  // Primary loop
  const PRIM_PUMP_X = 240;
  const PRIM_PUMP_Y = 390;
  const PRIM_PUMP_R = 20;

  const DRY_COOLER_X = 580;
  const DRY_COOLER_Y = 370;
  const DRY_COOLER_W = 120;
  const DRY_COOLER_H = 48;

  const selectedCduNode = selection?.kind === 'cdu';

  return (
    <div className="flex h-full flex-col bg-scenebg">
      {/* Header */}
      <div className="border-b border-slate-200 bg-white px-4 py-2 text-xs flex items-center gap-4 flex-wrap">
        <span className="font-semibold text-slate-700">Cooling P&ID</span>
        <span className="text-slate-500">SU: <span className="text-brand font-medium">{suId}</span></span>
        <span className="text-slate-500">CDU: <button onClick={() => select('cdu', cduId!)} className="text-brand font-medium hover:underline">{cduId}</button></span>
        <span className="text-slate-500">Setpoint: <span className="font-medium text-slate-800">{cdu.supplyTempSetpointC.toFixed(1)}°C</span></span>
        <span className="text-slate-500">Mode: <span className="font-medium text-slate-800">{cdu.controlMode}</span></span>
        <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${cdu.status === 'fault' ? 'bg-fault/10 text-fault' : cdu.status === 'warning' ? 'bg-warn/10 text-warn' : 'bg-ok/10 text-ok'}`}>
          {cdu.status}
        </span>
        {cdu.leakDetected && (
          <span className="rounded bg-fault/10 px-1.5 py-0.5 text-[10px] font-bold text-fault animate-pulse">
            LEAK DETECTED
          </span>
        )}
      </div>

      {/* SVG diagram */}
      <div className="min-h-0 flex-1 overflow-auto p-2">
        <svg width={SVG_W} height={SVG_H} style={{ minWidth: SVG_W, fontFamily: 'Inter, sans-serif' }}>

          {/* ── Section labels ─────────────────────────────────────────────── */}
          <text x={20} y={170} fontSize={9} fontWeight={600} fill="#94A3B8"
            style={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            SECONDARY LOOP (RACK SIDE)
          </text>
          <text x={20} y={360} fontSize={9} fontWeight={600} fill="#94A3B8"
            style={{ textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            PRIMARY LOOP (FACILITY SIDE)
          </text>

          {/* ── CDU box ──────────────────────────────────────────────────── */}
          <g onClick={() => select('cdu', cduId!)} style={{ cursor: 'pointer' }}>
            <rect x={CDU_X} y={CDU_Y} width={CDU_W} height={CDU_H} rx={6}
              fill={statusFill(cdu.status)} stroke={statusStroke(cdu.status)}
              strokeWidth={selectedCduNode ? 2.5 : 1.5}
            />
            <text x={CDU_X + CDU_W / 2} y={CDU_Y + 16} textAnchor="middle" fontSize={9} fontWeight={700} fill="#334155">CDU HX</text>
            <text x={CDU_X + CDU_W / 2} y={CDU_Y + 28} textAnchor="middle" fontSize={8} fill="#64748B">{cduId?.slice(-6)}</text>
            {/* Supply / Return labels */}
            <text x={CDU_X + CDU_W / 2} y={CDU_Y + 50} textAnchor="middle" fontSize={8} fill={COLD_STROKE}>2° supply: {secSupply.toFixed(1)}°C</text>
            <text x={CDU_X + CDU_W / 2} y={CDU_Y + 62} textAnchor="middle" fontSize={8} fill={HOT_STROKE}>2° return: {secReturn.toFixed(1)}°C</text>
            <text x={CDU_X + CDU_W / 2} y={CDU_Y + 76} textAnchor="middle" fontSize={8} fill={COLD_STROKE}>1° supply: {primarySupplyC.toFixed(1)}°C</text>
            <text x={CDU_X + CDU_W / 2} y={CDU_Y + 88} textAnchor="middle" fontSize={8} fill={HOT_STROKE}>1° return: {primaryReturnC.toFixed(1)}°C</text>
            <text x={CDU_X + CDU_W / 2} y={CDU_Y + 104} textAnchor="middle" fontSize={8} fill="#475569">Cap: {capUsed.toFixed(0)}/{cdu.capacityKw.toFixed(0)} kW</text>
          </g>

          {/* ── Supply pipe CDU → pump ──────────────────────────────────── */}
          <Pipe x1={CDU_X + CDU_W} y1={CDU_Y + 40} x2={PUMP_X - PUMP_R} y2={PUMP_Y + PUMP_R} color={COLD_STROKE} />

          {/* ── Pump ─────────────────────────────────────────────────────── */}
          <g onClick={() => select('pump', `pump-${cduId}`)} style={{ cursor: 'pointer' }}>
            <Circle x={PUMP_X} y={PUMP_Y + PUMP_R} r={PUMP_R}
              label={`P ${pumpSpeed.toFixed(0)}%`}
              fill={cdu.pumpState === 'fault' ? FAULT_FILL : '#EFF6FF'}
              stroke={cdu.pumpState === 'fault' ? '#DC2626' : '#60A5FA'}
            />
          </g>
          {/* Backup pump below */}
          <g style={{ opacity: 0.5 }}>
            <Circle x={PUMP_X} y={PUMP_Y + PUMP_R * 3 + 8} r={PUMP_R * 0.8}
              label="BU"
              fill={cdu.backupPumpState === 'fault' ? FAULT_FILL : '#F8FAFC'}
              stroke={cdu.backupPumpState === 'fault' ? '#DC2626' : NEUTRAL_STROKE}
            />
          </g>

          {/* ── Supply pipe pump → filter ──────────────────────────────── */}
          <Pipe x1={PUMP_X + PUMP_R} y1={PUMP_Y + PUMP_R} x2={FILTER_X} y2={FILTER_Y + FILTER_H / 2} color={COLD_STROKE} />

          {/* ── Filter ───────────────────────────────────────────────────── */}
          <g onClick={() => select('filter', `filter-${cduId}`)} style={{ cursor: 'pointer' }}>
            <Box
              x={FILTER_X} y={FILTER_Y} w={FILTER_W} h={FILTER_H}
              label="FLTR"
              sub={`ΔP ${filterDp.toFixed(1)}`}
              fill={cdu.filterClogPct > 80 ? FAULT_FILL : '#F8FAFC'}
              stroke={cdu.filterClogPct > 80 ? '#DC2626' : NEUTRAL_STROKE}
            />
          </g>

          {/* ── Supply pipe filter → supply header ─────────────────────── */}
          <Pipe x1={FILTER_X + FILTER_W} y1={FILTER_Y + FILTER_H / 2} x2={SUPPLY_HDR_X} y2={SUPPLY_HDR_Y + SUPPLY_HDR_H / 2} color={COLD_STROKE} />

          {/* ── Supply header (vertical bar) ─────────────────────────────── */}
          <rect x={SUPPLY_HDR_X} y={SUPPLY_HDR_Y} width={SUPPLY_HDR_W} height={SUPPLY_HDR_H}
            fill={COLD_STROKE} rx={3} />
          <text x={SUPPLY_HDR_X + SUPPLY_HDR_W / 2} y={SUPPLY_HDR_Y - 6}
            textAnchor="middle" fontSize={8} fill={COLD_STROKE} fontWeight={600}>
            SUPPLY HDR
          </text>
          <text x={SUPPLY_HDR_X + SUPPLY_HDR_W / 2} y={SUPPLY_HDR_Y + SUPPLY_HDR_H + 12}
            textAnchor="middle" fontSize={8} fill={COLD_STROKE}>
            {secFlow.toFixed(0)} L/min
          </text>

          {/* ── Rack branches ────────────────────────────────────────────── */}
          {Array.from({ length: RACK_COUNT }).map((_, i) => {
            const ry = RACK_START_Y + i * RACK_SPACING;
            const rackId = su?.rackIds[i];
            const rackTel = rackId ? frame?.rack[rackId] : null;
            const rackPower = rackTel?.powerKw ?? 0;
            const coIn = rackTel?.coolantInC ?? secSupply;
            const coOut = rackTel?.coolantOutC ?? secReturn;

            return (
              <g key={i}>
                {/* Supply branch */}
                <Pipe
                  x1={SUPPLY_HDR_X + SUPPLY_HDR_W}
                  y1={ry + RACK_H / 2}
                  x2={RACK_X}
                  y2={ry + RACK_H / 2}
                  color={COLD_STROKE}
                />
                {/* Rack box */}
                <g onClick={() => rackId && select('rack', rackId)} style={{ cursor: rackId ? 'pointer' : 'default' }}>
                  <rect x={RACK_X} y={ry} width={RACK_W} height={RACK_H} rx={4}
                    fill="#F8FAFC" stroke={NEUTRAL_STROKE} strokeWidth={1} />
                  <text x={RACK_X + RACK_W / 2} y={ry + 10} textAnchor="middle" fontSize={8} fontWeight={600} fill="#334155">
                    {rackId ? rackId.slice(-4) : `R${i}`}
                  </text>
                  <text x={RACK_X + RACK_W / 2} y={ry + 20} textAnchor="middle" fontSize={7} fill="#64748B">
                    {rackPower.toFixed(0)}kW {coIn.toFixed(0)}→{coOut.toFixed(0)}°C
                  </text>
                </g>
                {/* Return branch */}
                <Pipe
                  x1={RACK_X + RACK_W}
                  y1={ry + RACK_H / 2}
                  x2={RETURN_HDR_X}
                  y2={ry + RACK_H / 2}
                  color={HOT_STROKE}
                />
              </g>
            );
          })}

          {/* ── Return header ──────────────────────────────────────────────── */}
          <rect x={RETURN_HDR_X} y={RETURN_HDR_Y} width={RETURN_HDR_W} height={RETURN_HDR_H}
            fill={HOT_STROKE} rx={3} />
          <text x={RETURN_HDR_X + RETURN_HDR_W / 2} y={RETURN_HDR_Y - 6}
            textAnchor="middle" fontSize={8} fill={HOT_STROKE} fontWeight={600}>
            RETURN HDR
          </text>

          {/* ── Return pipe return header → CDU ────────────────────────── */}
          <Pipe
            x1={RETURN_HDR_X}
            y1={RETURN_HDR_Y + RETURN_HDR_H / 2}
            x2={CDU_X + CDU_W}
            y2={CDU_Y + 80}
            color={HOT_STROKE}
          />

          {/* ── Valve annotation ─────────────────────────────────────────── */}
          <text x={(CDU_X + CDU_W + PUMP_X - PUMP_R) / 2} y={PUMP_Y - 10}
            textAnchor="middle" fontSize={8} fill="#475569">
            Valve ~{valvePos}%
          </text>

          {/* ── Pressure/flow sensor diamonds ──────────────────────────── */}
          <SensorDiamond
            x={SUPPLY_HDR_X + SUPPLY_HDR_W / 2}
            y={SUPPLY_HDR_Y + SUPPLY_HDR_H + 28}
            label="DP"
            value={`${secDp.toFixed(1)} psid`}
          />

          {/* ── Chemistry sensor ─────────────────────────────────────────── */}
          <g>
            <Box x={660} y={185} w={80} h={52} label="CHEM"
              sub={`pH ${cdu.chemistry.pH.toFixed(1)} / ${cdu.chemistry.conductivityUScm.toFixed(0)}μS`}
              fill="#EFF6FF" stroke="#60A5FA"
            />
            <Pipe x1={RETURN_HDR_X + RETURN_HDR_W} y1={RETURN_HDR_Y + 20} x2={660} y2={211} color={HOT_STROKE} dashed />
          </g>

          {/* ── Leak pan ─────────────────────────────────────────────────── */}
          <g onClick={() => select('leak_detector', `leak-${cduId}`)} style={{ cursor: 'pointer' }}>
            <rect x={660} y={248} width={80} height={28} rx={4}
              fill={cdu.leakDetected ? FAULT_FILL : '#F0FDF4'}
              stroke={cdu.leakDetected ? '#DC2626' : '#16A34A'}
              strokeWidth={1.5}
            />
            <text x={700} y={262} textAnchor="middle" fontSize={8} fontWeight={600}
              fill={cdu.leakDetected ? '#DC2626' : '#16A34A'}>
              {cdu.leakDetected ? '⚠ LEAK PAN' : 'LEAK PAN: DRY'}
            </text>
          </g>

          {/* ── Primary loop ─────────────────────────────────────────────── */}
          {/* CDU primary inlet pipe (bottom of CDU) */}
          <Pipe x1={CDU_X + CDU_W / 2} y1={CDU_Y + CDU_H} x2={CDU_X + CDU_W / 2} y2={380} color={COLD_STROKE} />
          {/* Primary supply header (horizontal) */}
          <Pipe x1={CDU_X + CDU_W / 2} y1={380} x2={DRY_COOLER_X} y2={380} color={COLD_STROKE} />

          {/* Primary pump */}
          <g onClick={() => select('pump', `primary-pump`)} style={{ cursor: 'pointer' }}>
            <Circle x={PRIM_PUMP_X} y={PRIM_PUMP_Y} r={PRIM_PUMP_R}
              label={`PP ${wpPumpSpeed.toFixed(0)}%`}
              fill="#EFF6FF" stroke="#60A5FA"
            />
          </g>
          <Pipe x1={CDU_X + CDU_W / 2} y1={380} x2={PRIM_PUMP_X - PRIM_PUMP_R} y2={PRIM_PUMP_Y} color={COLD_STROKE} />
          <Pipe x1={PRIM_PUMP_X + PRIM_PUMP_R} y1={PRIM_PUMP_Y} x2={DRY_COOLER_X} y2={380} color={COLD_STROKE} />

          {/* Dry cooler */}
          <g onClick={() => select('dry_cooler', `dry-cooler`)} style={{ cursor: 'pointer' }}>
            <rect x={DRY_COOLER_X} y={DRY_COOLER_Y} width={DRY_COOLER_W} height={DRY_COOLER_H}
              rx={6} fill="#EFF6FF" stroke="#60A5FA" strokeWidth={1.5} />
            <text x={DRY_COOLER_X + DRY_COOLER_W / 2} y={DRY_COOLER_Y + 16}
              textAnchor="middle" fontSize={9} fontWeight={700} fill="#1E40AF">DRY COOLER</text>
            <text x={DRY_COOLER_X + DRY_COOLER_W / 2} y={DRY_COOLER_Y + 28}
              textAnchor="middle" fontSize={8} fill="#475569">
              approach: {wp?.dryCoolerApproachC?.toFixed(1) ?? '—'}°C
            </text>
            <text x={DRY_COOLER_X + DRY_COOLER_W / 2} y={DRY_COOLER_Y + 40}
              textAnchor="middle" fontSize={8} fill="#475569">
              rej: {wp?.rejectionLoadKw?.toFixed(0) ?? '—'}/{wp?.rejectionCapacityKw?.toFixed(0) ?? '—'} kW
            </text>
          </g>

          {/* Return line dry cooler → CDU */}
          <Pipe x1={DRY_COOLER_X + DRY_COOLER_W / 2} y1={DRY_COOLER_Y + DRY_COOLER_H}
            x2={DRY_COOLER_X + DRY_COOLER_W / 2} y2={440} color={HOT_STROKE} />
          <Pipe x1={CDU_X + CDU_W / 4} y1={440} x2={DRY_COOLER_X + DRY_COOLER_W / 2} y2={440} color={HOT_STROKE} />
          <Pipe x1={CDU_X + CDU_W / 4} y1={CDU_Y + CDU_H} x2={CDU_X + CDU_W / 4} y2={440} color={HOT_STROKE} />

          {/* Primary temp sensors */}
          <SensorDiamond x={CDU_X + CDU_W + 30} y={360}
            label="1° Sup" value={`${primarySupplyC.toFixed(1)}°C`} />
          <SensorDiamond x={DRY_COOLER_X - 30} y={420}
            label="1° Ret" value={`${primaryReturnC.toFixed(1)}°C`} />

          {/* Setpoint annotation on supply line */}
          <text x={PUMP_X + PUMP_R + 10} y={PUMP_Y - 6}
            fontSize={8} fill="#0066FF" fontWeight={600}>
            SP: {cdu.supplyTempSetpointC.toFixed(1)}°C
          </text>

          {/* Water plant status */}
          <g>
            <rect x={660} y={290} width={90} height={50} rx={5}
              fill={wp?.status === 'fault' ? FAULT_FILL : '#F0FDF4'}
              stroke={wp?.status === 'fault' ? '#DC2626' : '#16A34A'}
              strokeWidth={1} />
            <text x={705} y={304} textAnchor="middle" fontSize={8} fontWeight={700} fill="#334155">WATER PLANT</text>
            <text x={705} y={316} textAnchor="middle" fontSize={8} fill="#475569">
              {wp?.status ?? 'unknown'}
            </text>
            <text x={705} y={328} textAnchor="middle" fontSize={8} fill="#475569">
              {`Sup ${wp?.primarySupplyC?.toFixed(1) ?? '—'}°C`}
            </text>
          </g>

        </svg>
      </div>
    </div>
  );
}
