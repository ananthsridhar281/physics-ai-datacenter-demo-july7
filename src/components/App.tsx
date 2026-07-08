import { useEffect } from 'react';
import { Play, Pause, RotateCcw, Zap } from 'lucide-react';
import { useStore } from '../state/store';
import type { ActiveView } from '../state/store';
import { Breadcrumb } from './Breadcrumb';
import { OverlayToggles } from './OverlayToggles';
import { FacilityScene } from './FacilityScene';
import { DataHallScene } from './DataHallScene';
import { SUScene } from './SUScene';
import { RackScene } from './RackScene';
import { GpuColdPlateView } from './GpuColdPlateView';
import { Inspector } from './Inspector';
import { TopologyGraph } from './TopologyGraph';
import { ElectricalOneLine } from './ElectricalOneLine';
import { CoolingPID } from './CoolingPID';
import { TelemetryCharts } from './TelemetryCharts';
import { AlarmTimeline } from './AlarmTimeline';

const VIEW_TABS: { id: ActiveView; label: string }[] = [
  { id: '3d', label: '3D' },
  { id: 'topology', label: 'Topology' },
  { id: 'electrical', label: 'Electrical' },
  { id: 'pid', label: 'P&ID' },
  { id: 'controls', label: 'Controls' },
  { id: 'telemetry', label: 'Telemetry' },
];

function ActiveScene() {
  const selection = useStore((s) => s.selection);

  if (selection) {
    const { kind } = selection;
    if (kind === 'gpu' || kind === 'tray') return <GpuColdPlateView />;
    if (kind === 'rack') return <RackScene />;
    if (kind === 'su') return <SUScene />;
    if (kind === 'hall') return <DataHallScene />;
  }

  return <FacilityScene />;
}

export function App() {
  const topology = useStore((s) => s.topology);
  const mode = useStore((s) => s.mode);
  const frame = useStore((s) => s.frame);
  const simStatus = useStore((s) => s.simStatus);
  const activeView = useStore((s) => s.activeView);
  const init = useStore((s) => s.init);
  const play = useStore((s) => s.play);
  const pause = useStore((s) => s.pause);
  const reset = useStore((s) => s.reset);
  const setMode = useStore((s) => s.setMode);
  const setActiveView = useStore((s) => s.setActiveView);

  useEffect(() => {
    if (!topology) {
      init('100MW');
    }
    play();
    return () => {
      pause();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const alarmCount = frame?.alarms.filter((a) => a.active && !a.acknowledged).length ?? 0;
  const facilityPower = frame?.facilityPowerMw.toFixed(1) ?? '—';
  const activeRacks = frame?.activeRacks ?? '—';

  return (
    <div className="flex h-full flex-col bg-appbg font-sans">
      {/* ── Top bar ─────────────────────────────────────────────────────────── */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
        {/* Title */}
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand text-white">
            <Zap size={14} strokeWidth={2.5} />
          </div>
          <span className="font-display text-sm font-bold text-slate-900">
            AI Factory{' '}
            <span className="font-medium text-slate-400">—</span>{' '}
            Operational Digital Twin
          </span>
        </div>

        {/* Mode toggle */}
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-0.5">
          {(['100MW', '200MW'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setMode(m)}
              className={`rounded-md px-3 py-1 text-xs font-bold transition-colors ${
                mode === m
                  ? 'bg-white text-brand shadow-sm'
                  : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        {/* Sim controls + KPIs */}
        <div className="flex items-center gap-4">
          {/* Sim controls */}
          <div className="flex items-center gap-1">
            <button
              onClick={() => (simStatus === 'running' ? pause() : play())}
              title={simStatus === 'running' ? 'Pause' : 'Play'}
              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-brand"
            >
              {simStatus === 'running' ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <button
              onClick={reset}
              title="Reset"
              className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
            >
              <RotateCcw size={14} />
            </button>
          </div>

          {/* KPIs */}
          <div className="flex items-center gap-3 text-xs text-slate-600">
            <span>
              <span className="font-semibold text-slate-900">{facilityPower}</span>{' '}
              <span className="text-slate-400">MW</span>
            </span>
            <span>
              <span className="font-semibold text-slate-900">{activeRacks}</span>{' '}
              <span className="text-slate-400">racks</span>
            </span>
            {alarmCount > 0 && (
              <span className="rounded-full bg-fault px-2 py-0.5 font-bold text-white">
                {alarmCount} alarm{alarmCount !== 1 ? 's' : ''}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* ── View tab bar ────────────────────────────────────────────────────── */}
      <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-slate-200 bg-white px-4">
        {VIEW_TABS.map(({ id, label }) => (
          <button
            key={id}
            onClick={() => setActiveView(id)}
            className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
              activeView === id
                ? 'bg-slate-100 text-brand'
                : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* ── Main content ────────────────────────────────────────────────────── */}
      <div className="flex min-h-0 flex-1">
        {/* Left/main area */}
        <main className="flex min-w-0 flex-1 flex-col">
          {activeView === '3d' ? (
            <>
              {/* Breadcrumb + overlays */}
              <div className="shrink-0 border-b border-slate-100 bg-white">
                <Breadcrumb />
                <OverlayToggles />
              </div>
              {/* 3D scene area */}
              <div className="min-h-0 flex-1">
                <ActiveScene />
              </div>
            </>
          ) : activeView === 'topology' ? (
            <TopologyGraph />
          ) : activeView === 'electrical' ? (
            <ElectricalOneLine />
          ) : activeView === 'pid' ? (
            <CoolingPID />
          ) : activeView === 'telemetry' ? (
            <TelemetryCharts />
          ) : (
            <div className="flex h-full items-center justify-center text-slate-400">
              <span className="rounded-lg border border-dashed border-slate-300 px-8 py-6 text-sm">
                {VIEW_TABS.find((t) => t.id === activeView)?.label} view — coming in a later task
              </span>
            </div>
          )}
        </main>

        {/* Right dock — Inspector + AlarmTimeline */}
        <aside className="flex w-64 shrink-0 flex-col border-l border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Inspector
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            <Inspector />
          </div>
          <div className="border-t border-slate-100 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            Alarms
          </div>
          <div className="h-56 shrink-0 overflow-hidden border-t border-slate-50">
            <AlarmTimeline />
          </div>
        </aside>
      </div>

      {/* ── Bottom bar — ScenarioLauncher stub ──────────────────────────────── */}
      <footer className="flex h-10 shrink-0 items-center border-t border-slate-200 bg-white px-4">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
          Scenario Launcher
        </span>
        <span className="ml-3 text-xs text-slate-400">
          — scenario controls coming in a later task
        </span>
      </footer>
    </div>
  );
}
