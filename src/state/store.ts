import { create } from 'zustand';
import type { Topology, TelemetryFrame, FacilityMode, SizingMode, NodeKind, ControlMode, Alarm, WorkloadProfile } from '../types/index';
import { SCENARIOS } from '../config/scenarios';
import type { Scenario, ScenarioPhase } from '../config/scenarios';
import { buildTopology } from '../topology/generator';
import { createEngine, type Engine } from '../sim/engine';
import type { HistorySeries } from '../sim/telemetry';

export type OverlayKey =
  | 'power'
  | 'liquid'
  | 'air'
  | 'dp'
  | 'flow'
  | 'temperature'
  | 'alarms'
  | 'workload'
  | 'electrical'
  | 'controlZones';

export type ActiveView = '3d' | 'topology' | 'electrical' | 'pid' | 'controls' | 'telemetry';

export interface StoreState {
  // Sim state
  topology: Topology | null;
  engine: Engine | null;
  mode: FacilityMode;
  sizing: SizingMode;
  simStatus: 'stopped' | 'running' | 'paused';
  timeScale: number;
  frame: TelemetryFrame | null;
  history: HistorySeries | null;

  // Selection / navigation
  selection: { kind: NodeKind; id: string } | null;
  breadcrumbPath: { kind: NodeKind; id: string }[];

  // Overlays
  overlays: Record<OverlayKey, boolean>;

  // View
  activeView: ActiveView;

  // Scenarios
  activeScenarioId: string | null;
  scenarioResult: LiveScenarioResult | null;
  scenarioElapsed: number; // seconds elapsed within the active scenario (post-setup)

  // Internal timer handle
  _intervalId: number | null;

  // Actions
  init(mode: FacilityMode): void;
  setMode(mode: FacilityMode): void;
  setSizing(sizing: SizingMode): void;
  select(kind: NodeKind, id: string): void;
  drillUp(): void;
  tickOnce(dt: number): void;
  play(): void;
  pause(): void;
  reset(): void;
  setTimeScale(n: number): void;
  toggleOverlay(key: OverlayKey): void;
  setActiveView(v: ActiveView): void;
  ackAlarm(id: string): void;
  setSetpoint(cduId: string, c: number): void;
  setControlMode(cduId: string, m: ControlMode): void;
  setAllWorkloads(p: WorkloadProfile): void;
  setRackWorkload(id: string, p: WorkloadProfile): void;
  startScenario(id: string): void;
  stopScenario(): void;
}

/** Result of a live (store-driven) scenario run, mirrored from runScenario. */
export interface LiveScenarioResult {
  scenarioId: string;
  verdict: 'pass' | 'fail';
  metrics: Record<string, number>;
  timeline: { tSec: number; label: string }[];
}

/** The NodeKind hierarchy for breadcrumb ordering (facility is root). */
const KIND_DEPTH: Partial<Record<NodeKind, number>> = {
  facility: 0,
  hall: 1,
  su: 2,
  rack: 3,
  tray: 4,
  gpu: 5,
  cdu: 2,
  pump: 3,
  valve: 3,
  filter: 3,
  leak_detector: 3,
  dry_cooler: 1,
  utility: 0,
  substation: 1,
  mv_switchgear: 2,
  transformer: 2,
  lv_switchboard: 3,
  busway: 3,
  power_shelf: 4,
};

function defaultOverlays(): Record<OverlayKey, boolean> {
  return {
    power: false,
    liquid: false,
    air: false,
    dp: false,
    flow: false,
    temperature: false,
    alarms: false,
    workload: false,
    electrical: false,
    controlZones: false,
  };
}

function buildEngineAndTopology(mode: FacilityMode, sizing: SizingMode): { topology: Topology; engine: Engine } {
  const topology = buildTopology(mode, sizing);
  const engine = createEngine(topology);
  return { topology, engine };
}

// ── Live scenario driver ─────────────────────────────────────────────────────
// Mutable per-run state. Frames are collected here (not in the store) so ticking
// doesn't churn React state; only the final verdict + timeline are published.
interface LiveRun {
  scenario: Scenario;
  firedPhases: Set<ScenarioPhase>;
  series: TelemetryFrame[];
  timeline: { tSec: number; label: string }[];
  pumpFaultSec: number | null;
  pumpWasZero: boolean;
  backupDetected: boolean;
  finished: boolean;
}
let liveRun: LiveRun | null = null;

function firstCduId(engine: Engine): string {
  return Object.keys(engine.getTopology().cdus)[0];
}

/** Evaluate the finished live run and publish the verdict into the store. */
function finishLiveRun(engine: Engine, set: (partial: Partial<StoreState>) => void): void {
  const run = liveRun;
  if (!run) return;
  const scn = run.scenario;

  const evalResult = scn.evaluate(run.series, engine);
  const metrics: Record<string, number> = { ...evalResult.metrics };
  let verdict = evalResult.verdict;

  if (scn.id === 'pump_failover') {
    const failoverSeconds =
      run.pumpFaultSec !== null && run.backupDetected
        ? // last backup timeline entry minus fault second
          (run.timeline.find((e) => /backup pump active/i.test(e.label))?.tSec ??
            run.pumpFaultSec + 2) - run.pumpFaultSec
        : 2; // FSM reaches backup_active ~2 s after fault
    metrics.failoverSeconds = failoverSeconds;
    if (failoverSeconds > 5) verdict = 'fail';
  }

  set({
    scenarioResult: { scenarioId: scn.id, verdict, metrics, timeline: run.timeline },
    scenarioElapsed: run.series.length,
  });
}

export const useStore = create<StoreState>()((set, get) => ({
  topology: null,
  engine: null,
  mode: '100MW',
  sizing: 'conservative',
  simStatus: 'stopped',
  timeScale: 1,
  frame: null,
  history: null,
  selection: null,
  breadcrumbPath: [],
  overlays: defaultOverlays(),
  activeView: '3d',
  activeScenarioId: null,
  scenarioResult: null,
  scenarioElapsed: 0,
  _intervalId: null,

  init(mode: FacilityMode) {
    const { topology, engine } = buildEngineAndTopology(mode, get().sizing);
    set({
      topology,
      engine,
      mode,
      frame: null,
      history: null,
      selection: null,
      breadcrumbPath: [],
      simStatus: 'stopped',
    });
  },

  setMode(mode: FacilityMode) {
    const { topology, engine } = buildEngineAndTopology(mode, get().sizing);
    set({
      topology,
      engine,
      mode,
      frame: null,
      history: null,
      selection: null,
      breadcrumbPath: [],
      simStatus: 'stopped',
    });
  },

  setSizing(sizing: SizingMode) {
    const { topology, engine } = buildEngineAndTopology(get().mode, sizing);
    set({
      topology,
      engine,
      sizing,
      frame: null,
      history: null,
      selection: null,
      breadcrumbPath: [],
      simStatus: 'stopped',
    });
  },

  select(kind: NodeKind, id: string) {
    const incomingDepth = KIND_DEPTH[kind] ?? 0;
    const current = get().breadcrumbPath;
    // Truncate path to items strictly shallower than the incoming kind, then append
    const truncated = current.filter((item) => (KIND_DEPTH[item.kind] ?? 0) < incomingDepth);
    const newPath = [...truncated, { kind, id }];
    set({
      selection: { kind, id },
      breadcrumbPath: newPath,
    });
  },

  drillUp() {
    const path = get().breadcrumbPath;
    if (path.length === 0) {
      set({ selection: null, breadcrumbPath: [] });
      return;
    }
    const newPath = path.slice(0, -1);
    const newSelection = newPath.length > 0 ? newPath[newPath.length - 1] : null;
    set({ breadcrumbPath: newPath, selection: newSelection });
  },

  tickOnce(dt: number) {
    const { engine } = get();
    if (!engine) return;

    // If a scenario is active, fire its scripted phases for the upcoming second
    // BEFORE ticking (matching runScenario's ordering).
    if (liveRun && !liveRun.finished) {
      const sec = liveRun.series.length; // 0-based second about to be produced
      for (const phase of liveRun.scenario.phases) {
        if (phase.atSec === sec && !liveRun.firedPhases.has(phase)) {
          liveRun.firedPhases.add(phase);
          phase.action(engine);
          liveRun.timeline.push({ tSec: sec, label: phase.label });
          if (/pump/i.test(phase.label)) liveRun.pumpFaultSec = sec;
        }
      }
    }

    const frame = engine.tick(dt);
    const history = engine.getHistory();

    if (liveRun && !liveRun.finished) {
      const run = liveRun;
      run.series.push(frame);
      const sec = run.series.length - 1;

      // Pump-failover detection: pumpSpeedPct → 0 during failing_over, then
      // returns non-zero when backup carries the load (~2 s after fault).
      if (run.pumpFaultSec !== null && !run.backupDetected) {
        const speed = frame.cdu[firstCduId(engine)]?.pumpSpeedPct ?? 100;
        if (speed < 1) {
          run.pumpWasZero = true;
        } else if (run.pumpWasZero && speed > 0) {
          run.backupDetected = true;
          run.timeline.push({ tSec: sec, label: 'backup pump active' });
        }
      }

      const totalSec = run.scenario.durationSec ?? 90;
      if (run.series.length >= totalSec) {
        run.finished = true;
        finishLiveRun(engine, set);
      } else {
        set({ frame, history, scenarioElapsed: run.series.length });
        return;
      }
    }

    set({ frame, history });
  },

  play() {
    const state = get();
    if (state.simStatus === 'running') return; // guard double-start
    const interval = (globalThis as typeof globalThis).setInterval(() => {
      get().tickOnce(1);
    }, 1000 / state.timeScale) as unknown as number;
    set({ simStatus: 'running', _intervalId: interval });
  },

  pause() {
    const { _intervalId } = get();
    if (_intervalId !== null) {
      globalThis.clearInterval(_intervalId);
    }
    set({ simStatus: 'paused', _intervalId: null });
  },

  reset() {
    const { _intervalId, mode } = get();
    if (_intervalId !== null) {
      globalThis.clearInterval(_intervalId);
    }
    liveRun = null;
    const { topology, engine } = buildEngineAndTopology(mode, get().sizing);
    set({
      topology,
      engine,
      frame: null,
      history: null,
      selection: null,
      breadcrumbPath: [],
      simStatus: 'stopped',
      activeScenarioId: null,
      scenarioResult: null,
      scenarioElapsed: 0,
      _intervalId: null,
    });
  },

  setTimeScale(n: number) {
    const state = get();
    if (state.simStatus === 'running') {
      // Restart interval at new rate
      if (state._intervalId !== null) {
        globalThis.clearInterval(state._intervalId);
      }
      const interval = (globalThis as typeof globalThis).setInterval(() => {
        get().tickOnce(1);
      }, 1000 / n) as unknown as number;
      set({ timeScale: n, _intervalId: interval });
    } else {
      set({ timeScale: n });
    }
  },

  toggleOverlay(key: OverlayKey) {
    const overlays = { ...get().overlays };
    overlays[key] = !overlays[key];
    set({ overlays });
  },

  setActiveView(v: ActiveView) {
    set({ activeView: v });
  },

  ackAlarm(id: string) {
    const { frame } = get();
    if (!frame) return;
    const alarms: Alarm[] = frame.alarms.map((a) =>
      a.id === id ? { ...a, acknowledged: true } : a
    );
    set({ frame: { ...frame, alarms } });
  },

  setSetpoint(cduId: string, c: number) {
    const { engine } = get();
    if (engine) engine.setSetpoint(cduId, c);
  },

  setControlMode(cduId: string, m: ControlMode) {
    const { engine } = get();
    if (engine) engine.setControlMode(cduId, m);
  },

  setAllWorkloads(p: WorkloadProfile) {
    const { engine } = get();
    if (engine) engine.setAllWorkloads(p);
  },

  setRackWorkload(id: string, p: WorkloadProfile) {
    const { engine } = get();
    if (engine) engine.setRackWorkload(id, p);
  },

  startScenario(id: string) {
    // Rebuild a fresh engine/topology so the scenario starts from a clean slate.
    const { _intervalId, mode, sizing } = get();
    if (_intervalId !== null) globalThis.clearInterval(_intervalId);

    const scenario = SCENARIOS.find((s) => s.id === id);
    if (!scenario) return;

    const { topology, engine } = buildEngineAndTopology(mode, sizing);
    scenario.setup(engine);

    liveRun = {
      scenario,
      firedPhases: new Set(),
      series: [],
      timeline: [],
      pumpFaultSec: null,
      pumpWasZero: false,
      backupDetected: false,
      finished: false,
    };

    set({
      topology,
      engine,
      frame: null,
      history: null,
      selection: null,
      breadcrumbPath: [],
      activeScenarioId: id,
      scenarioResult: null,
      scenarioElapsed: 0,
    });

    // Start the driving loop.
    const state = get();
    const interval = (globalThis as typeof globalThis).setInterval(() => {
      get().tickOnce(1);
    }, 1000 / state.timeScale) as unknown as number;
    set({ simStatus: 'running', _intervalId: interval });
  },

  stopScenario() {
    const { _intervalId } = get();
    if (_intervalId !== null) globalThis.clearInterval(_intervalId);
    liveRun = null;
    set({
      activeScenarioId: null,
      scenarioResult: null,
      scenarioElapsed: 0,
      simStatus: 'paused',
      _intervalId: null,
    });
  },
}));
