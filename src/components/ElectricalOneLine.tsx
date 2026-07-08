import { useState } from 'react';
import { useStore } from '../state/store';
import type { ElectricalNode, NodeKind } from '../types/index';

// ── Color / status helpers ─────────────────────────────────────────────────

function statusColor(status: string): { fill: string; stroke: string; text: string } {
  if (status === 'fault') return { fill: '#FEF2F2', stroke: '#DC2626', text: '#991B1B' };
  if (status === 'warning' || status === 'degraded') return { fill: '#FFFBEB', stroke: '#D97706', text: '#92400E' };
  return { fill: '#F8FAFC', stroke: '#94A3B8', text: '#334155' };
}

// ── Constants ──────────────────────────────────────────────────────────────

const BOX_W = 110;
const BOX_H = 52;
const H_PAD = 24;
const V_PAD = 60;

// ── Component ─────────────────────────────────────────────────────────────

export function ElectricalOneLine() {
  const topology = useStore((s) => s.topology);
  const selection = useStore((s) => s.selection);
  const select = useStore((s) => s.select);
  const [highlighted, setHighlighted] = useState<string | null>(null);

  if (!topology) {
    return (
      <div className="flex h-full items-center justify-center text-slate-400 text-sm">
        Loading topology…
      </div>
    );
  }

  // Find selected hall if any
  const selectedHallId = selection?.kind === 'hall' ? selection.id :
    (selection?.kind === 'su' ? topology.sus[selection.id]?.hallId :
      (selection?.kind === 'rack' ? topology.racks[selection.id]?.hallId : null));

  const electrical = topology.electrical;

  // Build the tree to render: utility → substation → MV → (transformers for hall | all xfmrs)
  // Walk from root
  const rootId = topology.rootElectricalId;

  // Compute highlight chain for selected node
  const highlightChain = new Set<string>();
  if (highlighted) {
    let cur: ElectricalNode | undefined = electrical[highlighted];
    while (cur) {
      highlightChain.add(cur.id);
      cur = cur.parentId ? electrical[cur.parentId] : undefined;
    }
    // Also add children
    function addChildren(id: string) {
      highlightChain.add(id);
      (electrical[id]?.childIds ?? []).forEach(addChildren);
    }
    addChildren(highlighted);
  }

  // Build column data: always show utility→mv, then filter by hall
  const topPath = [rootId];
  let cur = electrical[rootId];
  while (cur && cur.childIds.length === 1) {
    const next = electrical[cur.childIds[0]];
    if (!next) break;
    topPath.push(next.id);
    cur = next;
  }
  // topPath is now [utility, substation, mv_switchgear]

  // Hall-level transformers
  const mvNode = electrical[topPath[topPath.length - 1]];
  const allXfmrIds = mvNode?.childIds ?? [];

  // Filter transformers by selected hall
  let visibleXfmrIds = allXfmrIds;
  if (selectedHallId) {
    // transformer id is elec-xfmr-{H} where hallId = hall-{H}
    const hallIdx = selectedHallId.replace('hall-', '');
    visibleXfmrIds = allXfmrIds.filter((id) => id === `elec-xfmr-${hallIdx}`);
  }

  // LV switchboards
  const lvIds = visibleXfmrIds.flatMap((xid) => electrical[xid]?.childIds ?? []);

  // Busways
  const selectedSuId = selection?.kind === 'su' ? selection.id : null;
  const busIds = lvIds.flatMap((lid) => {
    const children = electrical[lid]?.childIds ?? [];
    if (selectedSuId) {
      return children.filter((bid) => bid === `elec-busway-${selectedSuId}`);
    }
    // Show up to 4 buses per LV
    return children.slice(0, 4);
  });

  // Power shelves (only if SU selected)
  const shelfIds = selectedSuId
    ? busIds.flatMap((bid) => electrical[bid]?.childIds ?? [])
    : [];

  // Build level arrays
  const levelGroups: string[][] = [
    topPath,
    visibleXfmrIds.length > 0 ? visibleXfmrIds : [],
    lvIds.length > 0 ? lvIds : [],
    busIds.length > 0 ? busIds : [],
    shelfIds.length > 0 ? shelfIds : [],
  ].filter((g) => g.length > 0);

  // ── SVG layout ─────────────────────────────────────────────────────────
  const maxCols = Math.max(...levelGroups.map((g) => g.length));
  const svgWidth = Math.max(600, maxCols * (BOX_W + H_PAD) + H_PAD * 2);
  const svgHeight = levelGroups.length * (BOX_H + V_PAD) + V_PAD;

  function colX(idx: number, total: number): number {
    const groupWidth = total * BOX_W + (total - 1) * H_PAD;
    const startX = (svgWidth - groupWidth) / 2;
    return startX + idx * (BOX_W + H_PAD) + BOX_W / 2;
  }

  function levelY(level: number): number {
    return V_PAD / 2 + level * (BOX_H + V_PAD);
  }

  function handleNodeClick(id: string, kind: NodeKind) {
    setHighlighted(id === highlighted ? null : id);
    select(kind, id);
  }

  const selectedNodeId = selection?.kind ? (
    [
      'utility', 'substation', 'mv_switchgear', 'transformer',
      'lv_switchboard', 'busway', 'power_shelf',
    ].includes(selection.kind) ? selection.id : null
  ) : null;

  return (
    <div className="flex h-full flex-col bg-scenebg">
      <div className="border-b border-slate-200 bg-white px-4 py-2 text-xs">
        <span className="font-semibold text-slate-700">Electrical One-Line Diagram</span>
        <span className="ml-2 text-slate-400">
          {selectedHallId ? `Filtered to ${selectedHallId}` : 'Facility-wide'}
          {selectedSuId ? ` / ${selectedSuId}` : ''}
          {' — '}click a node to inspect + highlight path
        </span>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-2">
        <svg width={svgWidth} height={svgHeight} style={{ minWidth: svgWidth }}>
          {/* Draw connections */}
          {levelGroups.map((group, lvl) => {
            if (lvl === levelGroups.length - 1) return null;
            const nextGroup = levelGroups[lvl + 1];
            return group.map((parentId) => {
              const node = electrical[parentId];
              if (!node) return null;
              const parentIdx = group.indexOf(parentId);
              const px = colX(parentIdx, group.length);
              const py = levelY(lvl) + BOX_H;

              return node.childIds
                .filter((cid) => nextGroup.includes(cid))
                .map((childId) => {
                  const childIdx = nextGroup.indexOf(childId);
                  const cx2 = colX(childIdx, nextGroup.length);
                  const cy2 = levelY(lvl + 1);
                  const isHighlighted =
                    highlighted &&
                    (highlightChain.has(parentId) && highlightChain.has(childId));
                  return (
                    <line
                      key={`${parentId}-${childId}`}
                      x1={px}
                      y1={py}
                      x2={cx2}
                      y2={cy2}
                      stroke={isHighlighted ? '#0066FF' : '#CBD5E1'}
                      strokeWidth={isHighlighted ? 2 : 1}
                    />
                  );
                });
            });
          })}

          {/* Draw nodes */}
          {levelGroups.map((group, lvl) =>
            group.map((id, idx) => {
              const node = electrical[id];
              if (!node) return null;
              const x = colX(idx, group.length);
              const y = levelY(lvl);
              const colors = statusColor(node.status);
              const isSelected2 = id === selectedNodeId;
              const isHl = highlightChain.has(id);

              return (
                <g
                  key={id}
                  onClick={() => handleNodeClick(id, node.kind as NodeKind)}
                  style={{ cursor: 'pointer' }}
                >
                  <rect
                    x={x - BOX_W / 2}
                    y={y}
                    width={BOX_W}
                    height={BOX_H}
                    rx={5}
                    fill={colors.fill}
                    stroke={isSelected2 ? '#0066FF' : isHl ? '#60A5FA' : colors.stroke}
                    strokeWidth={isSelected2 ? 2.5 : isHl ? 1.5 : 1}
                  />
                  {/* Kind badge */}
                  <text
                    x={x}
                    y={y + 11}
                    textAnchor="middle"
                    fontSize={8}
                    fontWeight={600}
                    fill="#94A3B8"
                    style={{ fontFamily: 'Inter, sans-serif', textTransform: 'uppercase' }}
                  >
                    {node.kind.replace('_', ' ')}
                  </text>
                  {/* Power */}
                  <text
                    x={x}
                    y={y + 23}
                    textAnchor="middle"
                    fontSize={9}
                    fontWeight={700}
                    fill={colors.text}
                    style={{ fontFamily: 'Inter, sans-serif' }}
                  >
                    {node.powerKw >= 1000
                      ? `${(node.powerKw / 1000).toFixed(1)} MW`
                      : `${node.powerKw.toFixed(1)} kW`}
                  </text>
                  {/* Voltage */}
                  <text
                    x={x}
                    y={y + 34}
                    textAnchor="middle"
                    fontSize={8}
                    fill="#64748B"
                    style={{ fontFamily: 'Inter, sans-serif' }}
                  >
                    {node.voltageV >= 1000
                      ? `${(node.voltageV / 1000).toFixed(0)} kV`
                      : `${node.voltageV} V`}
                  </text>
                  {/* Utilization */}
                  <text
                    x={x}
                    y={y + 46}
                    textAnchor="middle"
                    fontSize={8}
                    fill={node.utilizationPct >= 90 ? '#DC2626' : node.utilizationPct >= 70 ? '#D97706' : '#16A34A'}
                    style={{ fontFamily: 'Inter, sans-serif' }}
                  >
                    {node.utilizationPct.toFixed(0)}% util
                  </text>
                </g>
              );
            })
          )}
        </svg>
      </div>

      {/* Selected node detail strip */}
      {selectedNodeId && electrical[selectedNodeId] && (() => {
        const n = electrical[selectedNodeId];
        return (
          <div className="border-t border-slate-200 bg-white px-4 py-2 text-xs flex items-center gap-6 flex-wrap">
            <span className="font-semibold text-slate-700">{n.name}</span>
            <span className="text-slate-500">
              <span className="font-medium text-slate-800">{n.powerKw.toFixed(1)}</span> kW
            </span>
            <span className="text-slate-500">
              <span className="font-medium text-slate-800">{(n.voltageV / 1000).toFixed(1)}</span> kV
            </span>
            <span className="text-slate-500">
              Util: <span className={`font-medium ${n.utilizationPct >= 90 ? 'text-fault' : n.utilizationPct >= 70 ? 'text-warn' : 'text-ok'}`}>{n.utilizationPct.toFixed(1)}%</span>
            </span>
            <span className="text-slate-500">
              Breaker: <span className="font-medium text-slate-800">{n.breakerRatingA} A</span>
            </span>
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${n.status === 'fault' ? 'bg-fault/10 text-fault' : n.status === 'warning' ? 'bg-warn/10 text-warn' : 'bg-ok/10 text-ok'}`}>
              {n.status}
            </span>
          </div>
        );
      })()}
    </div>
  );
}
