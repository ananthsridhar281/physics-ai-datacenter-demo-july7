import { useStore } from '../state/store';
import type { NodeKind } from '../types/index';

// ── Color helpers ──────────────────────────────────────────────────────────

function nodeColor(status: string): { fill: string; stroke: string; text: string } {
  if (status === 'fault') return { fill: '#FEF2F2', stroke: '#DC2626', text: '#991B1B' };
  if (status === 'warning' || status === 'degraded') return { fill: '#FFFBEB', stroke: '#D97706', text: '#92400E' };
  return { fill: '#F0FDF4', stroke: '#16A34A', text: '#14532D' };
}

/** Derive worst status from a list of statuses */
function worstStatus(statuses: string[]): string {
  if (statuses.includes('fault')) return 'fault';
  if (statuses.includes('warning') || statuses.includes('degraded')) return 'warning';
  return 'normal';
}

// ── Layout constants ───────────────────────────────────────────────────────
const NODE_W = 80;
const NODE_H = 28;
const H_GAP = 16;  // horizontal gap between nodes in same column
const V_GAP = 48;  // vertical gap between levels

// ── Component ─────────────────────────────────────────────────────────────

export function TopologyGraph() {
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

  const halls = Object.values(topology.halls);
  const selectedSuId = selection?.kind === 'su' ? selection.id : null;

  // Derive statuses
  function rackStatus(rackId: string): string {
    const tel = frame?.rack[rackId];
    if (!tel) return 'normal';
    if (tel.throttleMarginC < 5) return 'fault';
    if (tel.throttleMarginC < 15) return 'warning';
    return 'normal';
  }

  function suStatus(suId: string): string {
    const su = topology!.sus[suId];
    if (!su) return 'normal';
    return worstStatus([
      ...su.rackIds.map(rackStatus),
      topology!.cdus[su.cduId]?.status ?? 'normal',
    ]);
  }

  function hallStatus(hallId: string): string {
    const hall = topology!.halls[hallId];
    if (!hall) return 'normal';
    return worstStatus(hall.suIds.map(suStatus));
  }

  // ── Layout ────────────────────────────────────────────────────────────────
  // Col 0: Facility box
  // Col 1: Data Halls
  // Col 2: SUs (all SUs for the selected hall, else one per hall collapsed)
  // Col 3: Racks (only if an SU is selected and expanded)

  const facilityStatus = worstStatus(halls.map((h) => hallStatus(h.id)));

  // Selected hall (for driving which SUs to show)
  const selectedHallId = selection?.kind === 'hall' ? selection.id :
    (selectedSuId ? topology.sus[selectedSuId]?.hallId : null);

  // Build SU list: if a hall is selected, show all its SUs; else first SU per hall
  const suList = selectedHallId
    ? (topology.halls[selectedHallId]?.suIds ?? []).map((sid) => topology.sus[sid]).filter(Boolean)
    : halls.flatMap((h) => h.suIds.slice(0, 1).map((sid) => topology.sus[sid]).filter(Boolean));

  // Build rack list: only if an SU is selected (expanded)
  const expandedRackIds = selectedSuId ? (topology.sus[selectedSuId]?.rackIds ?? []) : [];

  // ── SVG sizing ────────────────────────────────────────────────────────────
  const levels = expandedRackIds.length > 0 ? 4 : 3;

  // Column x positions (center-x of each column)
  const col0X = NODE_W / 2 + 20;
  const col1X = col0X + NODE_W + 80;
  const col2X = col1X + NODE_W + 80;
  const col3X = col2X + NODE_W + 80;

  // Heights
  const facilityY = 40;
  const hallsStartY = facilityY + V_GAP + NODE_H;
  const susStartY = hallsStartY + V_GAP + NODE_H;
  const racksStartY = susStartY + V_GAP + NODE_H;

  function nodeY(index: number, startY: number, _count: number): number {
    return startY + index * (NODE_H + H_GAP);
  }

  const totalHeight = Math.max(
    facilityY + NODE_H + 24,
    hallsStartY + halls.length * (NODE_H + H_GAP) + 24,
    susStartY + suList.length * (NODE_H + H_GAP) + 24,
    expandedRackIds.length > 0 ? racksStartY + expandedRackIds.length * (NODE_H + H_GAP) + 24 : 0,
  );

  const svgWidth = levels === 4 ? col3X + NODE_W / 2 + 20 : col2X + NODE_W / 2 + 20;

  function NodeBox({
    x, y, label, sublabel, status, kind, id, selected,
  }: {
    x: number; y: number; label: string; sublabel?: string;
    status: string; kind: NodeKind; id: string; selected?: boolean;
  }) {
    const colors = nodeColor(status);
    return (
      <g
        onClick={() => select(kind, id)}
        style={{ cursor: 'pointer' }}
      >
        <rect
          x={x - NODE_W / 2}
          y={y}
          width={NODE_W}
          height={NODE_H}
          rx={5}
          fill={colors.fill}
          stroke={selected ? '#0066FF' : colors.stroke}
          strokeWidth={selected ? 2 : 1}
        />
        <text
          x={x}
          y={y + (sublabel ? 10 : 16)}
          textAnchor="middle"
          fontSize={9}
          fontWeight={600}
          fill={colors.text}
          style={{ fontFamily: 'Inter, sans-serif' }}
        >
          {label}
        </text>
        {sublabel && (
          <text
            x={x}
            y={y + 21}
            textAnchor="middle"
            fontSize={8}
            fill="#64748B"
            style={{ fontFamily: 'Inter, sans-serif' }}
          >
            {sublabel}
          </text>
        )}
      </g>
    );
  }

  function Line({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
    return (
      <line
        x1={x1} y1={y1} x2={x2} y2={y2}
        stroke="#CBD5E1"
        strokeWidth={1}
      />
    );
  }

  const isSelected = (kind: NodeKind, id: string) =>
    selection?.kind === kind && selection.id === id;

  return (
    <div className="flex h-full flex-col bg-scenebg">
      <div className="border-b border-slate-200 bg-white px-4 py-2 text-xs text-slate-500">
        <span className="font-semibold text-slate-700">Topology Graph</span>
        {' — '}click any node to select and inspect.
        {selectedSuId && (
          <span className="ml-2 text-brand">SU {selectedSuId} expanded to show racks.</span>
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-4">
        <svg
          width={svgWidth}
          height={totalHeight}
          style={{ minWidth: svgWidth }}
        >
          {/* ── Facility node ── */}
          <NodeBox
            x={col0X}
            y={facilityY}
            label={topology.facility.name.slice(0, 14)}
            sublabel={`${topology.facility.mode}`}
            status={facilityStatus}
            kind="facility"
            id={topology.facility.id}
            selected={isSelected('facility', topology.facility.id)}
          />

          {/* ── Halls ── */}
          {halls.map((hall, idx) => {
            const hy = nodeY(idx, hallsStartY, halls.length);
            const hs = hallStatus(hall.id);
            return (
              <g key={hall.id}>
                <Line
                  x1={col0X + NODE_W / 2}
                  y1={facilityY + NODE_H / 2}
                  x2={col1X - NODE_W / 2}
                  y2={hy + NODE_H / 2}
                />
                <NodeBox
                  x={col1X}
                  y={hy}
                  label={hall.name.slice(0, 12)}
                  sublabel={`${(frame?.hallPowerMw[hall.id] ?? 0).toFixed(1)} MW`}
                  status={hs}
                  kind="hall"
                  id={hall.id}
                  selected={isSelected('hall', hall.id)}
                />
              </g>
            );
          })}

          {/* ── SUs ── */}
          {suList.map((su, idx) => {
            if (!su) return null;
            const sy = nodeY(idx, susStartY, suList.length);
            const ss = suStatus(su.id);
            const parentHallIdx = halls.findIndex((h) => h.id === su.hallId);
            const parentHallY = nodeY(parentHallIdx, hallsStartY, halls.length) + NODE_H / 2;

            return (
              <g key={su.id}>
                <Line
                  x1={col1X + NODE_W / 2}
                  y1={parentHallY}
                  x2={col2X - NODE_W / 2}
                  y2={sy + NODE_H / 2}
                />
                <NodeBox
                  x={col2X}
                  y={sy}
                  label={su.id}
                  sublabel={`${su.rackCount} racks`}
                  status={ss}
                  kind="su"
                  id={su.id}
                  selected={isSelected('su', su.id)}
                />
              </g>
            );
          })}

          {/* ── Expanded racks ── */}
          {expandedRackIds.map((rackId, idx) => {
            const rack = topology.racks[rackId];
            if (!rack) return null;
            const ry = nodeY(idx, racksStartY, expandedRackIds.length);
            const rs = rackStatus(rackId);
            const parentSuIdx = suList.findIndex((s) => s?.id === selectedSuId);
            const parentSuY = nodeY(parentSuIdx >= 0 ? parentSuIdx : 0, susStartY, suList.length) + NODE_H / 2;
            const tel = frame?.rack[rackId];

            return (
              <g key={rackId}>
                <Line
                  x1={col2X + NODE_W / 2}
                  y1={parentSuY}
                  x2={col3X - NODE_W / 2}
                  y2={ry + NODE_H / 2}
                />
                <NodeBox
                  x={col3X}
                  y={ry}
                  label={rackId.slice(-6)}
                  sublabel={tel ? `${tel.powerKw.toFixed(0)}kW` : undefined}
                  status={rs}
                  kind="rack"
                  id={rackId}
                  selected={isSelected('rack', rackId)}
                />
              </g>
            );
          })}

          {/* ── Legend ── */}
          <g transform={`translate(${svgWidth - 110}, 12)`}>
            {(['normal', 'warning', 'fault'] as const).map((s, i) => {
              const colors = nodeColor(s);
              return (
                <g key={s} transform={`translate(0, ${i * 16})`}>
                  <rect x={0} y={0} width={12} height={12} rx={2} fill={colors.fill} stroke={colors.stroke} strokeWidth={1} />
                  <text x={16} y={10} fontSize={9} fill="#64748B" style={{ fontFamily: 'Inter, sans-serif' }}>
                    {s}
                  </text>
                </g>
              );
            })}
          </g>

          {/* Column labels */}
          {[
            { x: col0X, label: 'Facility' },
            { x: col1X, label: 'Halls' },
            { x: col2X, label: selectedHallId ? `${selectedHallId} SUs` : 'SUs (sample)' },
            ...(expandedRackIds.length > 0 ? [{ x: col3X, label: 'Racks' }] : []),
          ].map(({ x, label }) => (
            <text
              key={x}
              x={x}
              y={20}
              textAnchor="middle"
              fontSize={9}
              fontWeight={600}
              fill="#94A3B8"
              style={{ fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: '0.05em' }}
            >
              {label}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
