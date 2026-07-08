import { useEffect, useRef } from 'react';
import {
  LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { useStore } from '../state/store';

// ── Types ──────────────────────────────────────────────────────────────────

interface DataPoint {
  t: number;
  [key: string]: number;
}

const MAX_BUFFER = 120;

function trimBuffer(buf: DataPoint[]): DataPoint[] {
  return buf.length > MAX_BUFFER ? buf.slice(buf.length - MAX_BUFFER) : buf;
}

// ── Recharts chart component ───────────────────────────────────────────────

function MiniChart({
  title,
  data,
  series,
  unit,
}: {
  title: string;
  data: DataPoint[];
  series: { key: string; label: string; color: string }[];
  unit: string;
}) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3">
      <div className="mb-1 text-xs font-semibold text-slate-700">
        {title}
        <span className="ml-1 text-[10px] font-normal text-slate-400">({unit})</span>
      </div>
      <ResponsiveContainer width="100%" height={120}>
        <LineChart data={data} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" />
          <XAxis
            dataKey="t"
            tick={{ fontSize: 8, fill: '#94A3B8' }}
            tickFormatter={(v) => `${v}s`}
            interval="preserveStartEnd"
          />
          <YAxis tick={{ fontSize: 8, fill: '#94A3B8' }} width={36} />
          <Tooltip
            contentStyle={{ fontSize: 10, padding: '4px 8px', border: '1px solid #E2E8F0' }}
            formatter={(v: number, name: string) => [`${v.toFixed(2)} ${unit}`, name]}
            labelFormatter={(l) => `t=${l}s`}
          />
          {series.map(({ key, label, color }) => (
            <Line
              key={key}
              type="monotone"
              dataKey={key}
              name={label}
              stroke={color}
              dot={false}
              strokeWidth={1.5}
              isAnimationActive={false}
            />
          ))}
          {series.length > 1 && <Legend wrapperStyle={{ fontSize: 9 }} />}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── Main component ─────────────────────────────────────────────────────────

export function TelemetryCharts() {
  const history = useStore((s) => s.history);
  const frame = useStore((s) => s.frame);
  const selection = useStore((s) => s.selection);

  // Per-selection rolling buffers
  const rackBuf = useRef<DataPoint[]>([]);
  const cduBuf = useRef<DataPoint[]>([]);

  useEffect(() => {
    if (!frame) return;
    const t = frame.t;
    const { kind, id } = selection ?? {};

    if (kind === 'rack' && id) {
      const tel = frame.rack[id];
      if (tel) {
        rackBuf.current = trimBuffer([
          ...rackBuf.current,
          {
            t,
            power: parseFloat(tel.powerKw.toFixed(2)),
            coolantIn: parseFloat(tel.coolantInC.toFixed(2)),
            coolantOut: parseFloat(tel.coolantOutC.toFixed(2)),
            flow: parseFloat(tel.branchFlowLpm.toFixed(2)),
            junction: parseFloat(tel.hottestJunctionC.toFixed(2)),
          },
        ]);
      }
    }

    if (kind === 'cdu' && id) {
      const ft = frame.cdu[id];
      if (ft) {
        cduBuf.current = trimBuffer([
          ...cduBuf.current,
          {
            t,
            secSupply: parseFloat(ft.secondarySupplyTempC.toFixed(2)),
            secReturn: parseFloat(ft.secondaryReturnTempC.toFixed(2)),
            pumpSpeed: parseFloat(ft.pumpSpeedPct.toFixed(1)),
            dp: parseFloat(ft.secondaryDpPsid.toFixed(3)),
            flow: parseFloat(ft.secondaryFlowLpm.toFixed(1)),
          },
        ]);
      }
    }
  }, [frame, selection]);

  // Reset buffers on selection change
  const prevSelectionRef = useRef<string | null>(null);
  const selKey = selection ? `${selection.kind}:${selection.id}` : null;
  if (prevSelectionRef.current !== selKey) {
    prevSelectionRef.current = selKey;
    rackBuf.current = [];
    cduBuf.current = [];
  }

  // Build facility history data from store
  const facilityData: DataPoint[] = (() => {
    if (!history || history.t.length === 0) return [];
    const len = history.t.length;
    const start = Math.max(0, len - MAX_BUFFER);
    return history.t.slice(start).map((t, i) => ({
      t,
      powerMw: parseFloat((history.facilityPowerMw[start + i] ?? 0).toFixed(3)),
      heatMw: parseFloat((history.facilityHeatMw[start + i] ?? 0).toFixed(3)),
      activeRacks: history.activeRacks[start + i] ?? 0,
    }));
  })();

  const { kind, id } = selection ?? {};

  // Determine which charts to show
  if (kind === 'rack' && id && rackBuf.current.length > 0) {
    return (
      <div className="flex h-full flex-col bg-scenebg">
        <div className="border-b border-slate-200 bg-white px-4 py-2 text-xs">
          <span className="font-semibold text-slate-700">Telemetry — Rack</span>
          <span className="ml-2 text-slate-400">{id}</span>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-auto p-3">
          <MiniChart
            title="Power"
            data={rackBuf.current}
            series={[{ key: 'power', label: 'Power', color: '#0066FF' }]}
            unit="kW"
          />
          <MiniChart
            title="Coolant Temps"
            data={rackBuf.current}
            series={[
              { key: 'coolantIn', label: 'In', color: '#2563EB' },
              { key: 'coolantOut', label: 'Out', color: '#EA580C' },
            ]}
            unit="°C"
          />
          <MiniChart
            title="Branch Flow"
            data={rackBuf.current}
            series={[{ key: 'flow', label: 'Flow', color: '#0891B2' }]}
            unit="L/min"
          />
          <MiniChart
            title="Hottest Junction"
            data={rackBuf.current}
            series={[{ key: 'junction', label: 'Junction', color: '#DC2626' }]}
            unit="°C"
          />
        </div>
      </div>
    );
  }

  if (kind === 'cdu' && id && cduBuf.current.length > 0) {
    return (
      <div className="flex h-full flex-col bg-scenebg">
        <div className="border-b border-slate-200 bg-white px-4 py-2 text-xs">
          <span className="font-semibold text-slate-700">Telemetry — CDU</span>
          <span className="ml-2 text-slate-400">{id}</span>
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-auto p-3">
          <MiniChart
            title="Secondary Temps"
            data={cduBuf.current}
            series={[
              { key: 'secSupply', label: 'Supply', color: '#2563EB' },
              { key: 'secReturn', label: 'Return', color: '#EA580C' },
            ]}
            unit="°C"
          />
          <MiniChart
            title="Pump Speed"
            data={cduBuf.current}
            series={[{ key: 'pumpSpeed', label: 'Speed', color: '#7C3AED' }]}
            unit="%"
          />
          <MiniChart
            title="Secondary ΔP"
            data={cduBuf.current}
            series={[{ key: 'dp', label: 'ΔP', color: '#0891B2' }]}
            unit="psid"
          />
          <MiniChart
            title="Secondary Flow"
            data={cduBuf.current}
            series={[{ key: 'flow', label: 'Flow', color: '#0066FF' }]}
            unit="L/min"
          />
        </div>
      </div>
    );
  }

  // Facility-level fallback
  return (
    <div className="flex h-full flex-col bg-scenebg">
      <div className="border-b border-slate-200 bg-white px-4 py-2 text-xs">
        <span className="font-semibold text-slate-700">Telemetry — Facility</span>
        {selection && (
          <span className="ml-2 text-slate-400">
            (no per-{selection.kind} stream yet — run sim a few seconds then reselect)
          </span>
        )}
      </div>
      <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 overflow-auto p-3">
        <MiniChart
          title="Facility IT Power"
          data={facilityData}
          series={[{ key: 'powerMw', label: 'IT Power', color: '#0066FF' }]}
          unit="MW"
        />
        <MiniChart
          title="Facility Heat Rejection"
          data={facilityData}
          series={[{ key: 'heatMw', label: 'Heat', color: '#EA580C' }]}
          unit="MW"
        />
        <MiniChart
          title="Active Racks"
          data={facilityData}
          series={[{ key: 'activeRacks', label: 'Racks', color: '#16A34A' }]}
          unit="count"
        />
        <div className="flex items-center justify-center rounded-lg border border-dashed border-slate-200 bg-white p-3 text-xs text-slate-400">
          Select a rack or CDU for per-node charts
        </div>
      </div>
    </div>
  );
}
