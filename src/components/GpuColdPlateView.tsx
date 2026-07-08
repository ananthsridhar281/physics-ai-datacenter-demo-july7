import { useStore } from '../state/store';

// ── Helpers ────────────────────────────────────────────────────────────────

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * Math.max(0, Math.min(1, t));
}

function heatGradient(fraction: number): string {
  // 0 = cold blue, 1 = hot orange/red
  const r = Math.round(lerp(37, 234, fraction));
  const g = Math.round(lerp(99, 88, fraction));
  const b = Math.round(lerp(235, 12, fraction));
  return `rgb(${r},${g},${b})`;
}

function thermalBadge(tempC: number, maxC = 90): React.ReactNode {
  const f = Math.max(0, Math.min(1, (tempC - 40) / (maxC - 40)));
  const color = heatGradient(f);
  const textColor = f > 0.55 ? '#fff' : '#0f172a';
  return (
    <span
      style={{
        background: color,
        color: textColor,
        borderRadius: 4,
        padding: '1px 6px',
        fontWeight: 700,
        fontSize: 12,
      }}
    >
      {tempC.toFixed(1)}°C
    </span>
  );
}

function marginBar(marginC: number, maxMargin = 30): React.ReactNode {
  const f = Math.max(0, Math.min(1, marginC / maxMargin));
  const color = f > 0.5 ? '#16A34A' : f > 0.25 ? '#D97706' : '#DC2626';
  const label = f > 0.5 ? 'OK' : f > 0.25 ? 'WARN' : 'CRIT';
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div style={{ flex: 1, background: '#E2E8F0', borderRadius: 4, height: 8, overflow: 'hidden' }}>
        <div style={{ width: `${f * 100}%`, height: '100%', background: color, borderRadius: 4 }} />
      </div>
      <span style={{ color, fontWeight: 700, fontSize: 11, minWidth: 32 }}>{label}</span>
      <span style={{ color: '#475569', fontSize: 11 }}>{marginC.toFixed(1)}°C left</span>
    </div>
  );
}

// ── Row helpers ────────────────────────────────────────────────────────────

function Row({ label, value, unit, accent }: { label: string; value: React.ReactNode; unit?: string; accent?: string }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0', borderBottom: '1px solid #F1F5F9' }}>
      <span style={{ fontSize: 12, color: '#64748B' }}>{label}</span>
      <span style={{ fontSize: 12, fontWeight: 600, color: accent ?? '#0F172A' }}>
        {value}{unit && <span style={{ fontWeight: 400, color: '#94A3B8', marginLeft: 3 }}>{unit}</span>}
      </span>
    </div>
  );
}

// ── Device stack diagram (SVG) ─────────────────────────────────────────────

function DeviceStackDiagram({
  junctionC,
  coolantInC,
  coolantOutC,
  heatFluxWcm2,
  throttleMarginC,
}: {
  junctionC: number;
  coolantInC: number;
  coolantOutC: number;
  heatFluxWcm2: number;
  throttleMarginC: number;
}) {
  const jFrac  = Math.max(0, Math.min(1, (junctionC - 40) / 50));
  const cpFrac = Math.max(0, Math.min(1, (coolantOutC - coolantInC) / 20));

  const GPU_COLOR = heatGradient(jFrac);
  const CP_COLOR  = heatGradient(cpFrac * 0.6);

  return (
    <svg
      viewBox="0 0 260 320"
      width={260}
      height={320}
      style={{ fontFamily: 'Inter, sans-serif', overflow: 'visible' }}
    >
      {/* ── GPU die ── */}
      <rect x={55} y={20} width={150} height={55} rx={6} fill={GPU_COLOR} stroke="#fff" strokeWidth={1.5} />
      <text x={130} y={42} textAnchor="middle" fill="#fff" fontSize={11} fontWeight={700}>GPU Die</text>
      <text x={130} y={58} textAnchor="middle" fill="rgba(255,255,255,0.85)" fontSize={9}>Tjunction = {junctionC.toFixed(1)}°C</text>
      <text x={130} y={70} textAnchor="middle" fill="rgba(255,255,255,0.75)" fontSize={8}>
        q″ = {heatFluxWcm2.toFixed(1)} W/cm²
      </text>

      {/* ── HBM stacks ── */}
      <rect x={55} y={80} width={60} height={28} rx={4} fill="#7C3AED" stroke="#fff" strokeWidth={1} />
      <text x={85} y={98} textAnchor="middle" fill="#fff" fontSize={9} fontWeight={600}>HBM</text>
      <rect x={145} y={80} width={60} height={28} rx={4} fill="#7C3AED" stroke="#fff" strokeWidth={1} />
      <text x={175} y={98} textAnchor="middle" fill="#fff" fontSize={9} fontWeight={600}>HBM</text>

      {/* ── Interface TIM ── */}
      <rect x={55} y={112} width={150} height={12} rx={2} fill="#CBD5E1" stroke="#94A3B8" strokeWidth={0.5} />
      <text x={130} y={122} textAnchor="middle" fill="#475569" fontSize={8}>TIM (thermal paste)</text>

      {/* ── Cold plate ── */}
      <rect x={40} y={128} width={180} height={50} rx={6} fill={CP_COLOR} stroke="#2563EB" strokeWidth={2} />
      <text x={130} y={148} textAnchor="middle" fill="#fff" fontSize={11} fontWeight={700}>Cold Plate</text>
      <text x={130} y={164} textAnchor="middle" fill="rgba(255,255,255,0.9)" fontSize={9}>
        Tin={coolantInC.toFixed(1)}°C → Tout={coolantOutC.toFixed(1)}°C
      </text>
      <text x={130} y={174} textAnchor="middle" fill="rgba(255,255,255,0.75)" fontSize={8}>
        ΔT = {(coolantOutC - coolantInC).toFixed(1)}°C
      </text>

      {/* ── Supply arrow (left) ── */}
      <line x1={20} y1={200} x2={20} y2={145} stroke="#2563EB" strokeWidth={2.5} markerEnd="url(#arrowUp)" />
      <text x={20} y={215} textAnchor="middle" fill="#2563EB" fontSize={8} fontWeight={600}>Supply</text>
      <text x={20} y={225} textAnchor="middle" fill="#2563EB" fontSize={8}>{coolantInC.toFixed(1)}°C</text>

      {/* ── Return arrow (right) ── */}
      <line x1={240} y1={145} x2={240} y2={200} stroke="#EA580C" strokeWidth={2.5} markerEnd="url(#arrowDown)" />
      <text x={240} y={215} textAnchor="middle" fill="#EA580C" fontSize={8} fontWeight={600}>Return</text>
      <text x={240} y={225} textAnchor="middle" fill="#EA580C" fontSize={8}>{coolantOutC.toFixed(1)}°C</text>

      {/* ── Package outline ── */}
      <rect x={40} y={15} width={180} height={130} rx={8} fill="none" stroke="#CBD5E1" strokeWidth={1} strokeDasharray="5 3" />
      <text x={130} y={10} textAnchor="middle" fill="#94A3B8" fontSize={8}>Package boundary</text>

      {/* ── Thermal margin bar ── */}
      <text x={55} y={250} fill="#64748B" fontSize={9} fontWeight={600}>Throttle margin</text>
      <rect x={55} y={256} width={150} height={9} rx={4} fill="#E2E8F0" />
      <rect
        x={55}
        y={256}
        width={Math.max(0, Math.min(150, (throttleMarginC / 30) * 150))}
        height={9}
        rx={4}
        fill={throttleMarginC > 15 ? '#16A34A' : throttleMarginC > 7 ? '#D97706' : '#DC2626'}
      />
      <text x={130} y={278} textAnchor="middle" fill="#475569" fontSize={9}>
        {throttleMarginC.toFixed(1)}°C remaining before throttle
      </text>

      {/* Arrows */}
      <defs>
        <marker id="arrowUp" markerWidth="8" markerHeight="8" refX="4" refY="2" orient="auto">
          <polygon points="0,6 4,0 8,6" fill="#2563EB" />
        </marker>
        <marker id="arrowDown" markerWidth="8" markerHeight="8" refX="4" refY="6" orient="auto">
          <polygon points="0,0 4,6 8,0" fill="#EA580C" />
        </marker>
      </defs>
    </svg>
  );
}

// ── GpuColdPlateView (main export) ────────────────────────────────────────

export function GpuColdPlateView() {
  const topology        = useStore((s) => s.topology);
  const frame           = useStore((s) => s.frame);
  const breadcrumbPath  = useStore((s) => s.breadcrumbPath);
  const selection       = useStore((s) => s.selection);

  // Resolve rack from selection or breadcrumb
  const rackEntry = breadcrumbPath.find((e) => e.kind === 'rack');
  const rackId    = rackEntry?.id
    ?? (selection?.kind === 'rack' ? selection.id : null)
    ?? (selection?.kind === 'tray' ? topology?.trays[selection.id]?.rackId : null)
    ?? null;
  const rack    = rackId ? topology?.racks[rackId] : null;
  const rackTel = rackId ? frame?.rack[rackId] : null;

  // Also try to get tray
  const trayEntry = breadcrumbPath.find((e) => e.kind === 'tray');
  const trayId    = trayEntry?.id ?? (selection?.kind === 'tray' ? selection.id : null);
  const tray      = trayId ? topology?.trays[trayId] : null;

  if (!topology || !rack || !rackTel) {
    return (
      <div className="flex h-full items-center justify-center bg-scenebg text-slate-400">
        <span className="text-sm">Select a rack or tray to view GPU cold plate details</span>
      </div>
    );
  }

  // Derive approximate per-GPU telemetry from rack values
  const junctionC       = rackTel.hottestJunctionC;
  const coolantInC      = rackTel.coolantInC;
  const coolantOutC     = rackTel.coolantOutC;
  const throttleMarginC = rackTel.throttleMarginC;
  // Heat flux proxy: liquidHeatKw / (rack GPU count × cold plate area proxy)
  const gpuCount = rack.gpuCount || 128;
  const heatFluxWcm2 = (rackTel.liquidHeatKw * 1000) / (gpuCount * 70); // 70 cm² proxy die area

  const trayLabel = tray ? `Tray ${trayId?.split('-').pop()}` : 'Rack aggregate';

  return (
    <div className="flex h-full overflow-auto bg-scenebg p-6">
      <div className="mx-auto flex max-w-3xl gap-8">
        {/* Left: device stack diagram */}
        <div className="flex shrink-0 flex-col items-center">
          <h3 className="mb-3 font-display text-sm font-bold text-slate-700">
            Device Stack — {trayLabel}
          </h3>
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <DeviceStackDiagram
              junctionC={junctionC}
              coolantInC={coolantInC}
              coolantOutC={coolantOutC}
              heatFluxWcm2={heatFluxWcm2}
              throttleMarginC={throttleMarginC}
            />
          </div>
        </div>

        {/* Right: telemetry cards */}
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          {/* Rack ID + breadcrumb hint */}
          <div>
            <div className="font-display text-base font-bold text-slate-900">{rackId}</div>
            <div className="text-xs text-slate-400">
              {tray ? `Tray ${trayId} · ` : ''}GPU Cold Plate Telemetry
            </div>
          </div>

          {/* Thermal */}
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Thermal
            </div>
            <Row label="Hottest junction" value={thermalBadge(junctionC)} />
            <Row label="Coolant supply" value={coolantInC.toFixed(1)} unit="°C" accent="#2563EB" />
            <Row label="Coolant return" value={coolantOutC.toFixed(1)} unit="°C" accent="#EA580C" />
            <Row label="ΔT coolant" value={(coolantOutC - coolantInC).toFixed(1)} unit="°C" />
            <Row label="Heat flux proxy" value={heatFluxWcm2.toFixed(2)} unit="W/cm²" />
            <div style={{ paddingTop: 8 }}>
              <div className="mb-1 text-xs text-slate-400">Throttle margin</div>
              {marginBar(throttleMarginC)}
            </div>
          </div>

          {/* Hydraulics */}
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Hydraulics
            </div>
            <Row label="Branch flow" value={rackTel.branchFlowLpm.toFixed(1)} unit="L/min" accent="#7C3AED" />
            <Row label="Branch ΔP" value={rackTel.branchDpKpa.toFixed(1)} unit="kPa" />
          </div>

          {/* Power */}
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
              Power
            </div>
            <Row label="Total rack power" value={rackTel.powerKw.toFixed(1)} unit="kW" accent="#D97706" />
            <Row label="Liquid-cooled" value={rackTel.liquidHeatKw.toFixed(1)} unit="kW" accent="#2563EB" />
            <Row label="Air-cooled" value={rackTel.airHeatKw.toFixed(1)} unit="kW" accent="#64748B" />
          </div>

          {/* Tray-level note */}
          {!tray && (
            <div className="rounded-lg border border-dashed border-slate-200 px-4 py-3 text-xs text-slate-400">
              Click a tray in the rack scene to see per-tray values.
              Values shown are rack-aggregate, approximated across {rack.trayIds.length} trays.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
