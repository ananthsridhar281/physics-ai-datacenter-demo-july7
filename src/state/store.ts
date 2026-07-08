import { create } from 'zustand';
import type { Topology, TelemetryFrame, FacilityMode, SizingMode, NodeKind, ControlMode, Alarm } from '../types/index';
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
  scenarioResult: unknown | null;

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
  startScenario(id: string): void;
  stopScenario(): void;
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
    const frame = engine.tick(dt);
    const history = engine.getHistory();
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
    const { topology, engine } = buildEngineAndTopology(mode, get().sizing);
    set({
      topology,
      engine,
      frame: null,
      history: null,
      selection: null,
      breadcrumbPath: [],
      simStatus: 'stopped',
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

  startScenario(id: string) {
    set({ activeScenarioId: id, scenarioResult: null });
  },

  stopScenario() {
    set({ activeScenarioId: null, scenarioResult: null });
  },
}));
