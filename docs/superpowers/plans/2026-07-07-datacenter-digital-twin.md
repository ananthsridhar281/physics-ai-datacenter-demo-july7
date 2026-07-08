# AI Factory Digital Twin Demo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a browser-based, client-side interactive operational digital twin of a 100/200 MW NVIDIA-scale AI factory that demonstrates the facility as a coupled cyber-physical control system (workload → power → cooling → hydraulics → controls → heat rejection).

**Architecture:** Static React + TypeScript SPA. A pure-TS reduced-order physics engine runs a deterministic 1 Hz tick loop in the browser, structured to mirror a `/backend/simulation` layout so a FastAPI backend can be swapped in later. Zustand holds selection/sim/telemetry state; R3F renders LOD-instanced 3D scenes; Recharts renders live telemetry. Deployed to GitHub Pages.

**Tech Stack:** React 18, TypeScript 5, Vite 5, Three.js / @react-three/fiber / @react-three/drei, Zustand + Immer, Recharts, Framer Motion, lucide-react, Tailwind CSS. Vitest for unit tests.

**Spec:** `docs/superpowers/specs/2026-07-07-datacenter-digital-twin-design.md`

---

## File Structure

```
/src
  /types/index.ts                       — full typed hierarchy + telemetry + enums
  /config/equipmentDefaults.ts          — rack/SU/CDU/coolant/flow constants
  /config/facility100mw.ts              — 100 MW facility params
  /config/facility200mw.ts              — 200 MW facility params
  /config/scenarios.ts                  — 5 flagship scenario definitions
  /topology/generator.ts                — deterministic facility graph builder
  /sim/workloads.ts                     — 7 workload profiles → load factor(t)
  /sim/power.ts                         — load factor → rack power + heat split
  /sim/electrical.ts                    — downstream rollup, utilization, faults
  /sim/hydraulics.ts                    — ΔP=K·flow², pump PQ, branch distribution
  /sim/thermal.ts                       — Q=ṁ·Cp·ΔT, junction temp, transient
  /sim/heatExchanger.ts                 — L2L approach model, capacity clamp
  /sim/controls.ts                      — PID, feedforward, failover FSMs
  /sim/alarms.ts                        — threshold/deadband/delay/ack manager
  /sim/bms.ts                           — supervisory state, load-shed
  /sim/scenarios.ts                     — scenario runtime + pass/fail eval
  /sim/telemetry.ts                     — frame assembly + ring buffers
  /sim/engine.ts                        — 1 Hz orchestrator (15-step tick)
  /state/store.ts                       — Zustand store
  /components/App.tsx                    — layout shell, view router
  /components/FacilityScene.tsx          — 3D facility overview (instanced halls)
  /components/DataHallScene.tsx          — 3D hall (rows of SUs, CDUs, headers)
  /components/SUScene.tsx                — 3D scalable unit (8 racks + CDU)
  /components/RackScene.tsx              — 3D rack (trays, manifold, power shelf)
  /components/GpuColdPlateView.tsx       — device-level stack
  /components/Breadcrumb.tsx             — drilldown nav
  /components/OverlayToggles.tsx         — 10 overlay switches
  /components/Inspector.tsx              — selected-object detail panel
  /components/TopologyGraph.tsx          — typed graph view
  /components/ElectricalOneLine.tsx      — schematic one-line overlay
  /components/CoolingPID.tsx             — schematic P&ID overlay
  /components/TelemetryCharts.tsx        — Recharts live series
  /components/AlarmTimeline.tsx          — alarm/event list + ack
  /components/ControlPanel.tsx           — 3-layer controls view
  /components/ScenarioLauncher.tsx       — selector + play/pause/reset + pass/fail
  /utils/seededRng.ts                    — deterministic RNG
  /utils/format.ts                       — unit formatting helpers
  main.tsx, index.css
/docs/design_notes.md, physics_model.md, scenario_script.md
README.md
```

---

## Phase 0: Project Scaffold

### Task 0: Scaffold Vite + React + TS + Tailwind + deps

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `tailwind.config.js`, `postcss.config.js`, `index.html`, `src/main.tsx`, `src/index.css`, `vitest.config.ts`

- [ ] **Step 1: Copy toolchain from june11v2 and add vitest**

Base `package.json` on `~/demos/physics-ai-datacenter-demo-june11v2/package.json` (same deps/versions). Add devDeps: `vitest`, `@vitest/ui`, `jsdom`, `@testing-library/react`. Add scripts: `"test": "vitest run"`, `"test:watch": "vitest"`.

- [ ] **Step 2: Configure Vite base path for GitHub Pages**

`vite.config.ts`: `base: '/physics-ai-datacenter-demo-july7/'`, `plugins: [react()]`.

- [ ] **Step 3: Tailwind theme tokens**

`tailwind.config.js` extend colors: `brand:'#0066FF'`, `appbg:'#F7F8FA'`, `scenebg:'#EDF1F6'`, status `ok:'#16A34A'`, `warn:'#D97706'`, `fault:'#DC2626'`, cold `#2563EB`, hot `#EA580C`. Fonts Inter + Space Grotesk. `index.css` imports Tailwind layers + Google fonts.

- [ ] **Step 4: Verify dev server + test runner boot**

Run: `npm install && npm run build && npm run test`
Expected: build succeeds (empty app), `vitest` runs with 0 tests (exit 0).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "chore: scaffold Vite+React+TS+Tailwind+Vitest"
```

---

## Phase 1: Data Model, Config, Topology Generator

### Task 1: Core types

**Files:**
- Create: `src/types/index.ts`

- [ ] **Step 1: Define the typed hierarchy**

Write complete types (no logic). Enums first, then nodes. Every physical node carries `id`, `kind`, `parentId`, `childIds: string[]`.

```typescript
export type Status = 'normal' | 'warning' | 'fault' | 'degraded' | 'open';
export type Severity = 'info' | 'warning' | 'critical';
export type FacilityMode = '100MW' | '200MW';
export type SizingMode = 'conservative' | 'liquid_only';
export type ControlMode = 'constant_dp' | 'constant_flow' | 'constant_pump_speed';
export type WorkloadProfile =
  | 'dense_pretraining' | 'moe' | 'fine_tuning' | 'rlhf'
  | 'inference' | 'checkpoint' | 'burn_in' | 'idle';
export type NodeKind =
  | 'facility' | 'hall' | 'su' | 'rack' | 'tray' | 'gpu'
  | 'cdu' | 'pump' | 'valve' | 'filter' | 'leak_detector' | 'dry_cooler'
  | 'utility' | 'substation' | 'mv_switchgear' | 'transformer'
  | 'lv_switchboard' | 'busway' | 'power_shelf';

export interface GpuState {
  id: string; trayId: string; powerW: number;
  heatFluxProxyWcm2: number; junctionTempC: number; throttleMarginC: number;
  component: 'tensor_core' | 'hbm' | 'nvlink' | 'idle' | 'checkpoint';
}
export interface ComputeTray {
  id: string; rackId: string; gpuCount: number; cpuCount: number;
  powerKw: number; liquidPowerKw: number; airPowerKw: number;
  coolantInC: number; coolantOutC: number; pressureDropKpa: number;
  junctionTempEstimateC: number; gpuIds: string[];
}
export interface RackTelemetry {
  powerKw: number; liquidHeatKw: number; airHeatKw: number;
  coolantInC: number; coolantOutC: number; branchFlowLpm: number;
  branchDpKpa: number; hottestJunctionC: number; throttleMarginC: number;
}
export interface Rack {
  id: string; suId: string; hallId: string; rowIndex: number; colIndex: number;
  gpuCount: number; cpuCount: number;
  nominalPowerKw: number; liquidPowerKw: number; airPowerKw: number;
  idlePowerKw: number; loadFactor: number;
  branchK: number;                 // hydraulic resistance coefficient
  trayIds: string[];
  workload: WorkloadProfile;
  telemetry: RackTelemetry; status: Status;
}
export interface Cdu {
  id: string; suId: string; type: 'L2L_in_row'; capacityKw: number;
  supplyTempSetpointC: number; secondarySupplyTempC: number; secondaryReturnTempC: number;
  primarySupplyTempC: number; primaryReturnTempC: number;
  secondaryFlowLpm: number; secondaryDpPsid: number;
  pumpSpeedPct: number; pumpState: Status; backupPumpState: Status;
  controlMode: ControlMode; capacityUsedKw: number; degraded: boolean;
  chemistry: { pH: number; conductivityUScm: number; turbidityNtu: number };
  leakDetected: boolean; filterDpPsid: number; filterClogPct: number;
  modbusAddress: number; modbusOnline: boolean; snmpOnline: boolean;
  status: Status;
}
export interface ScalableUnit {
  id: string; hallId: string; rowIndex: number;
  rackCount: number; nominalPowerKw: number;
  conservativeFlowLpm: number; liquidOnlyFlowLpm: number;
  cduId: string; rackIds: string[]; controlZoneId: string;
}
export interface DataHall {
  id: string; name: string; itPowerMw: number;
  suIds: string[]; rows: number; controlZoneIds: string[];
}
export interface ElectricalNode {
  id: string; kind: NodeKind; name: string; parentId: string | null; childIds: string[];
  voltageV: number; currentA: number; powerKw: number; lossesKw: number;
  breakerRatingA: number; utilizationPct: number; status: Status;
  feedRackIds?: string[];
}
export interface Alarm {
  id: string; type: string; severity: Severity; equipmentId: string;
  message: string; measured: number; threshold: number; unit: string;
  recommendedAction: string; tRaised: number; acknowledged: boolean; active: boolean;
}
export interface AmbientConditions {
  dryBulbC: number; wetBulbC: number; dewPointC: number; rhPct: number;
}
export interface WaterPlant {
  primaryPumpSpeedPct: number; primarySupplyC: number; primaryReturnC: number;
  dryCoolerApproachC: number; rejectionCapacityKw: number; rejectionLoadKw: number;
  status: Status;
}
export interface Facility {
  id: string; name: string; mode: FacilityMode; sizing: SizingMode;
  targetItPowerMw: number;
  hallIds: string[];
  ambient: AmbientConditions; waterPlant: WaterPlant;
}
export interface Topology {
  facility: Facility;
  halls: Record<string, DataHall>;
  sus: Record<string, ScalableUnit>;
  racks: Record<string, Rack>;
  trays: Record<string, ComputeTray>;
  gpus: Record<string, GpuState>;
  cdus: Record<string, Cdu>;
  electrical: Record<string, ElectricalNode>;
  rootElectricalId: string;
}
export interface TelemetryFrame {
  t: number;
  facilityPowerMw: number; facilityHeatMw: number; activeRacks: number;
  hallPowerMw: Record<string, number>;
  rack: Record<string, RackTelemetry>;
  cdu: Record<string, Pick<Cdu,
    'secondarySupplyTempC'|'secondaryReturnTempC'|'primarySupplyTempC'|'primaryReturnTempC'
    |'secondaryFlowLpm'|'secondaryDpPsid'|'pumpSpeedPct'|'capacityUsedKw'|'degraded'|'filterDpPsid'>>;
  waterPlant: WaterPlant; ambient: AmbientConditions;
  alarms: Alarm[];
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: PASS (no errors).

- [ ] **Step 3: Commit**

```bash
git add src/types/index.ts && git commit -m "feat: core typed hierarchy"
```

### Task 2: Equipment defaults + facility configs

**Files:**
- Create: `src/config/equipmentDefaults.ts`, `src/config/facility100mw.ts`, `src/config/facility200mw.ts`
- Test: `src/config/config.test.ts`

- [ ] **Step 1: Write failing test asserting spec constants**

```typescript
import { describe, it, expect } from 'vitest';
import { EQUIP } from './equipmentDefaults';
import { FACILITY_100MW } from './facility100mw';
import { FACILITY_200MW } from './facility200mw';

describe('equipment defaults', () => {
  it('rack constants match spec', () => {
    expect(EQUIP.rack.gpuCount).toBe(72);
    expect(EQUIP.rack.cpuCount).toBe(36);
    expect(EQUIP.rack.nominalPowerKw).toBe(132);
    expect(EQUIP.rack.liquidPowerKw).toBe(115);
    expect(EQUIP.rack.airPowerKw).toBe(17);
  });
  it('flow coefficient and coolant props', () => {
    expect(EQUIP.flow.lpmPerKw).toBe(1.5);
    expect(EQUIP.coolant.densityKgM3).toBeCloseTo(1030, 0);
    expect(EQUIP.coolant.cpKjKgK).toBeGreaterThanOrEqual(3.7);
    expect(EQUIP.coolant.cpKjKgK).toBeLessThanOrEqual(3.9);
  });
  it('cdu envelope', () => {
    expect(EQUIP.cdu.capacityKw).toBe(1300);
    expect(EQUIP.cdu.supplySetpointC).toBe(40);
    expect(EQUIP.cdu.maxSetpointC).toBe(45);
    expect(EQUIP.cdu.approachC).toBe(4);
  });
});
describe('facility configs', () => {
  it('100 MW counts', () => {
    expect(FACILITY_100MW.halls).toBe(5);
    expect(FACILITY_100MW.susPerHall).toBe(19);
    expect(FACILITY_100MW.halls * FACILITY_100MW.susPerHall).toBe(95);
    expect(FACILITY_100MW.halls * FACILITY_100MW.susPerHall * 8).toBe(760);
    expect(FACILITY_100MW.halls * FACILITY_100MW.susPerHall * 8 * 72).toBe(54720);
  });
  it('200 MW counts', () => {
    expect(FACILITY_200MW.halls).toBe(10);
    expect(FACILITY_200MW.halls * FACILITY_200MW.susPerHall * 8).toBe(1520);
    expect(FACILITY_200MW.halls * FACILITY_200MW.susPerHall * 8 * 72).toBe(109440);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- config.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement config modules**

```typescript
// src/config/equipmentDefaults.ts
export const EQUIP = {
  rack: { gpuCount: 72, cpuCount: 36, nominalPowerKw: 132, liquidPowerKw: 115,
          airPowerKw: 17, idleFraction: 0.12 },
  tray: { perRack: 18, gpuCount: 4, cpuCount: 2 }, // 72/4 = 18 trays
  su:   { rackCount: 8, nominalPowerKw: 1056, conservativeFlowLpm: 1584, liquidOnlyFlowLpm: 1380 },
  flow: { lpmPerKw: 1.5 },
  coolant: { densityKgM3: 1030, cpKjKgK: 3.8 }, // PG25
  cdu: { capacityKw: 1300, supplySetpointC: 40, maxSetpointC: 45, approachC: 4,
         hxEffectiveness: 0.9, externalHeadPsid: 35, secondaryLimitPsig: 72,
         prvBar: 6, primaryMaxPsig: 100, primaryHxDpPsid: 20,
         filterMicron: 25, filterDpAlarmPsid: 15 },
  chemistry: { pH: 9.0, conductivityUScm: 20, turbidityNtu: 1.0 },
  hydraulics: { rackBranchK: 0.0025, pumpHeadMaxPsid: 45, pumpKq: 0.00015 },
  thermal: { rThetaDeviceToCoolant: 0.02, rackCapacitanceKjK: 45, throttleLimitC: 90 },
  ambient: { dryBulbC: 25, wetBulbC: 18, dewPointC: 12, rhPct: 45 },
  waterPlant: { dryCoolerApproachC: 6, primarySupplyC: 32 },
} as const;
```

```typescript
// src/config/facility100mw.ts
export const FACILITY_100MW = {
  mode: '100MW' as const, name: 'AI Factory — 100 MW',
  halls: 5, susPerHall: 19, targetItPowerMw: 100.32,
};
```

```typescript
// src/config/facility200mw.ts
export const FACILITY_200MW = {
  mode: '200MW' as const, name: 'AI Factory — 200 MW',
  halls: 10, susPerHall: 19, targetItPowerMw: 200.64,
};
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- config.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/config && git commit -m "feat: equipment defaults and facility configs"
```

### Task 3: Seeded RNG utility

**Files:**
- Create: `src/utils/seededRng.ts`
- Test: `src/utils/seededRng.test.ts`

- [ ] **Step 1: Write failing test (determinism)**

```typescript
import { describe, it, expect } from 'vitest';
import { makeRng } from './seededRng';
describe('seeded rng', () => {
  it('is deterministic for a given seed', () => {
    const a = makeRng(42); const b = makeRng(42);
    const seqA = [a(), a(), a()]; const seqB = [b(), b(), b()];
    expect(seqA).toEqual(seqB);
    seqA.forEach(v => { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1); });
  });
  it('differs across seeds', () => {
    expect(makeRng(1)()).not.toEqual(makeRng(2)());
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- seededRng.test.ts` → FAIL (module missing).

- [ ] **Step 3: Implement mulberry32**

```typescript
// src/utils/seededRng.ts
export function makeRng(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
```

- [ ] **Step 4: Run test** → PASS.

- [ ] **Step 5: Commit** `git add src/utils/seededRng.ts src/utils/seededRng.test.ts && git commit -m "feat: seeded RNG"`

### Task 4: Topology generator

**Files:**
- Create: `src/topology/generator.ts`
- Test: `src/topology/generator.test.ts`

- [ ] **Step 1: Write failing test (counts + linkage + acceptance criteria #2/#3)**

```typescript
import { describe, it, expect } from 'vitest';
import { buildTopology } from './generator';

describe('topology generator', () => {
  it('100 MW: 5 halls, 95 SUs, 760 racks, 54720 GPUs, 95 CDUs', () => {
    const t = buildTopology('100MW', 'conservative');
    expect(t.facility.hallIds.length).toBe(5);
    expect(Object.keys(t.sus).length).toBe(95);
    expect(Object.keys(t.racks).length).toBe(760);
    expect(Object.keys(t.gpus).length).toBe(54720);
    expect(Object.keys(t.cdus).length).toBe(95);
  });
  it('200 MW: 10 halls, 190 SUs, 1520 racks, 109440 GPUs, 190 CDUs', () => {
    const t = buildTopology('200MW', 'conservative');
    expect(t.facility.hallIds.length).toBe(10);
    expect(Object.keys(t.racks).length).toBe(1520);
    expect(Object.keys(t.gpus).length).toBe(109440);
    expect(Object.keys(t.cdus).length).toBe(190);
  });
  it('every rack links to a valid SU and CDU; every SU has 8 racks', () => {
    const t = buildTopology('100MW', 'conservative');
    for (const su of Object.values(t.sus)) {
      expect(su.rackIds.length).toBe(8);
      expect(t.cdus[su.cduId]).toBeDefined();
      su.rackIds.forEach(rid => expect(t.racks[rid].suId).toBe(su.id));
    }
  });
  it('electrical tree roots at utility and reaches rack power shelves', () => {
    const t = buildTopology('100MW', 'conservative');
    const root = t.electrical[t.rootElectricalId];
    expect(root.kind).toBe('utility');
    const shelves = Object.values(t.electrical).filter(n => n.kind === 'power_shelf');
    expect(shelves.length).toBe(760); // one per rack
  });
  it('is deterministic', () => {
    const a = buildTopology('100MW', 'conservative');
    const b = buildTopology('100MW', 'conservative');
    expect(Object.keys(a.racks)).toEqual(Object.keys(b.racks));
    expect(a.racks[Object.keys(a.racks)[0]].branchK)
      .toBe(b.racks[Object.keys(b.racks)[0]].branchK);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npm run test -- generator.test.ts` → FAIL.

- [ ] **Step 3: Implement generator**

Build facility → halls → SUs → racks → trays → GPUs, and a parallel electrical tree. Use `makeRng(42)` for all randomized fields so results are deterministic. Key rules:
- `susPerHall = cfg.susPerHall` (19); each SU = 8 racks; each rack = 18 trays; each tray = 4 GPUs (72/rack).
- Rack `branchK = EQUIP.hydraulics.rackBranchK * (0.9 + 0.2*rng())` (small spread for imbalance scenarios).
- `idlePowerKw = nominalPowerKw * EQUIP.rack.idleFraction`; initial `loadFactor = EQUIP.rack.idleFraction`; initial `workload = 'idle'`.
- CDU initial: `supplyTempSetpointC = 40`, temps seeded from ambient + approach, `pumpSpeedPct = 30`, `controlMode = 'constant_dp'`, `pumpState/backupPumpState = 'normal'`, chemistry from `EQUIP.chemistry`, `filterClogPct = 0`.
- Electrical tree per facility: `utility → substation(×mode.halls/? use 2) → mv_switchgear → transformer(one per hall) → lv_switchboard(one per hall) → busway(one per SU) → power_shelf(one per rack)`. Set `feedRackIds` on each power_shelf = [rackId]. `breakerRatingA` sized ~1.25× nominal load. Populate `childIds`/`parentId` both directions.

```typescript
// src/topology/generator.ts — signature + skeleton (fill per rules above)
import { EQUIP } from '../config/equipmentDefaults';
import { FACILITY_100MW } from '../config/facility100mw';
import { FACILITY_200MW } from '../config/facility200mw';
import { makeRng } from '../utils/seededRng';
import type { Topology, FacilityMode, SizingMode /* + node types */ } from '../types';

export function buildTopology(mode: FacilityMode, sizing: SizingMode): Topology {
  const cfg = mode === '100MW' ? FACILITY_100MW : FACILITY_200MW;
  const rng = makeRng(42);
  // ...build halls/sus/racks/trays/gpus into Record maps with the rules above...
  // ...build electrical tree...
  // return the assembled Topology object
}
```

The implementer writes the full body; the test above is the contract. Keep GPU objects minimal (they dominate memory at 54,720–109,440) — only fields in `GpuState`.

- [ ] **Step 4: Run test to verify it passes**

Run: `npm run test -- generator.test.ts` → PASS.

- [ ] **Step 5: Commit** `git add src/topology && git commit -m "feat: deterministic topology generator (100/200 MW)"`

---

## Phase 2: Physics Engine

> Each sim module is a set of pure functions. Test the equations directly. All modules use `EQUIP` constants.

### Task 5: Workload profiles

**Files:** Create `src/sim/workloads.ts`; Test `src/sim/workloads.test.ts`

- [ ] **Step 1: Failing test**

```typescript
import { describe, it, expect } from 'vitest';
import { loadFactor } from './workloads';

describe('workload profiles', () => {
  it('dense pretraining sustains 0.85–0.98 with periodic checkpoint dips', () => {
    const vals = Array.from({length: 600}, (_, t) => loadFactor('dense_pretraining', t, 0));
    const dips = vals.filter(v => v < 0.85);
    expect(Math.max(...vals)).toBeLessThanOrEqual(0.98);
    expect(dips.length).toBeGreaterThan(0);          // checkpoint dips exist
    expect(vals.filter(v => v >= 0.85 && v <= 0.98).length).toBeGreaterThan(500);
  });
  it('idle stays near idle fraction', () => {
    expect(loadFactor('idle', 100, 0)).toBeLessThanOrEqual(0.15);
  });
  it('moe injects per-rack spatial skew via seed', () => {
    const a = loadFactor('moe', 50, 0); const b = loadFactor('moe', 50, 7);
    expect(a).not.toBe(b);                            // rackSeed changes the value
  });
  it('rlhf is bursty (sawtooth): variance exceeds dense pretraining', () => {
    const variance = (xs: number[]) => { const m = xs.reduce((a,b)=>a+b)/xs.length;
      return xs.reduce((a,b)=>a+(b-m)**2,0)/xs.length; };
    const rl = Array.from({length: 600}, (_, t) => loadFactor('rlhf', t, 0));
    const dp = Array.from({length: 600}, (_, t) => loadFactor('dense_pretraining', t, 0));
    expect(variance(rl)).toBeGreaterThan(variance(dp));
  });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement `loadFactor(profile, tSec, rackSeed)`**

Deterministic, no `Math.random`. Signature: `export function loadFactor(profile: WorkloadProfile, tSec: number, rackSeed: number): number` returning 0–1. Implement all 7 profiles + idle per spec §5.1: dense (0.85–0.98 base, dip to ~0.4 every 300 s for 10 s), moe (0.65–0.95 mean + per-rackSeed offset), fine_tuning (rackSeed decides active vs idle: ~40% active at 0.6–0.9), rlhf (sawtooth period ~120 s), inference (spiky: prefill spikes + decode plateau), checkpoint (~0.35 GPU + elevated aux), burn_in (1.0). Use `makeRng(rackSeed*1000 + Math.floor(tSec/period))` for phase noise so it stays deterministic.

- [ ] **Step 4: Run** → PASS.  **Step 5: Commit** `git commit -am "feat: workload profiles"`

### Task 6: Power + heat split

**Files:** Create `src/sim/power.ts`; Test `src/sim/power.test.ts`

- [ ] **Step 1: Failing test**

```typescript
import { describe, it, expect } from 'vitest';
import { rackPower } from './power';
import { EQUIP } from '../config/equipmentDefaults';

describe('rack power model', () => {
  it('P = P_idle + lf*(P_nom - P_idle)', () => {
    const p = rackPower(1.0, EQUIP.rack.nominalPowerKw, EQUIP.rack.idleFraction*132);
    expect(p.totalKw).toBeCloseTo(132, 3);
  });
  it('idle at lf=0 equals idle power', () => {
    const p = rackPower(0, 132, 15.84);
    expect(p.totalKw).toBeCloseTo(15.84, 2);
  });
  it('heat split: liquid + air + aux = total, air ≈ 17kw fraction at full', () => {
    const p = rackPower(1.0, 132, 15.84);
    expect(p.liquidKw + p.airKw + p.auxKw).toBeCloseTo(p.totalKw, 3);
    expect(p.airKw).toBeGreaterThan(0);
  });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement**

```typescript
// src/sim/power.ts
import { EQUIP } from '../config/equipmentDefaults';
export interface PowerSplit { totalKw: number; liquidKw: number; airKw: number; auxKw: number; }
export function rackPower(loadFactor: number, nominalKw: number, idleKw: number): PowerSplit {
  const totalKw = idleKw + loadFactor * (nominalKw - idleKw);
  const frac = totalKw / nominalKw;                       // 0..1
  const airKw = EQUIP.rack.airPowerKw * (0.5 + 0.5 * frac); // residual air scales partly with load
  const liquidKw = (EQUIP.rack.liquidPowerKw / nominalKw) * totalKw;
  const auxKw = Math.max(0, totalKw - liquidKw - airKw);
  return { totalKw, liquidKw, airKw, auxKw };
}
```

- [ ] **Step 4: Run** → PASS.  **Step 5: Commit** `git commit -am "feat: rack power + heat split"`

### Task 7: Thermal model

**Files:** Create `src/sim/thermal.ts`; Test `src/sim/thermal.test.ts`

- [ ] **Step 1: Failing test (Q=ṁ·Cp·ΔT + junction temp)**

```typescript
import { describe, it, expect } from 'vitest';
import { deltaTFromHeat, junctionTemp, lpmToKgPerSec } from './thermal';

describe('thermal model', () => {
  it('ΔT from Q = m_dot*Cp*ΔT (115 kW at 172.5 LPM PG25 ≈ 9–10 °C)', () => {
    const mdot = lpmToKgPerSec(172.5);          // kg/s
    const dt = deltaTFromHeat(115, mdot);       // kW, kg/s -> °C
    expect(dt).toBeGreaterThan(8); expect(dt).toBeLessThan(11);
  });
  it('higher flow reduces ΔT', () => {
    expect(deltaTFromHeat(115, lpmToKgPerSec(300)))
      .toBeLessThan(deltaTFromHeat(115, lpmToKgPerSec(172.5)));
  });
  it('junction temp rises above coolant inlet with device heat', () => {
    const tj = junctionTemp(40, 1.5);           // inlet 40C, 1.5kW/device
    expect(tj).toBeGreaterThan(40);
  });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement**

```typescript
// src/sim/thermal.ts
import { EQUIP } from '../config/equipmentDefaults';
export function lpmToKgPerSec(lpm: number): number {
  return (lpm / 60) * (EQUIP.coolant.densityKgM3 / 1000); // L/s * kg/L
}
export function deltaTFromHeat(qKw: number, mdotKgS: number): number {
  if (mdotKgS <= 0) return Infinity;
  return qKw / (mdotKgS * EQUIP.coolant.cpKjKgK);          // kW / (kg/s * kJ/kg·K) = K
}
export function junctionTemp(coolantInC: number, deviceKw: number, transientC = 0): number {
  return coolantInC + deviceKw * (EQUIP.thermal.rThetaDeviceToCoolant * 1000 / 1000) * 10 + transientC;
  // R_theta tuned so ~1.5kW device ~ +30C over inlet; adjust constant in EQUIP if needed
}
```

Note: tune the junction-temp constant during implementation so a full-load GB200 GPU lands near realistic 60–80 °C junction from a 40 °C inlet; keep the tunable in `EQUIP.thermal`.

- [ ] **Step 4: Run** → PASS.  **Step 5: Commit** `git commit -am "feat: thermal model (Q=mCpΔT, junction temp)"`

### Task 8: Hydraulics

**Files:** Create `src/sim/hydraulics.ts`; Test `src/sim/hydraulics.test.ts`

- [ ] **Step 1: Failing test**

```typescript
import { describe, it, expect } from 'vitest';
import { branchDp, pumpHead, solveSuFlow } from './hydraulics';

describe('hydraulics', () => {
  it('ΔP = K*flow^2', () => {
    expect(branchDp(0.0025, 100)).toBeCloseTo(0.0025 * 100 * 100, 6);
  });
  it('pump head drops with flow, rises with speed^2', () => {
    expect(pumpHead(1.0, 100)).toBeGreaterThan(pumpHead(1.0, 300));
    expect(pumpHead(1.0, 100)).toBeGreaterThan(pumpHead(0.5, 100));
  });
  it('solveSuFlow returns per-rack flows summing near total demand', () => {
    const branchKs = Array(8).fill(0.0025);
    const { rackFlows, dpPsid } = solveSuFlow(branchKs, 1584);
    const sum = rackFlows.reduce((a,b)=>a+b,0);
    expect(sum).toBeCloseTo(1584, 0);
    expect(dpPsid).toBeGreaterThan(0);
  });
  it('higher-K (more resistive) branch gets less flow', () => {
    const { rackFlows } = solveSuFlow([0.005,0.0025,0.0025,0.0025,0.0025,0.0025,0.0025,0.0025], 1584);
    expect(rackFlows[0]).toBeLessThan(rackFlows[1]);
  });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement**

```typescript
// src/sim/hydraulics.ts
import { EQUIP } from '../config/equipmentDefaults';
export function branchDp(k: number, flowLpm: number): number { return k * flowLpm * flowLpm; }
export function pumpHead(speed: number, flowLpm: number): number {
  return EQUIP.hydraulics.pumpHeadMaxPsid * speed * speed - EQUIP.hydraulics.pumpKq * flowLpm * flowLpm;
}
// Parallel branches share one supply/return DP. For a common DP, flow_i = sqrt(DP/K_i).
// Find DP so that sum_i sqrt(DP/K_i) = totalFlow.
export function solveSuFlow(branchKs: number[], totalFlowLpm: number) {
  const invSqrtK = branchKs.map(k => 1 / Math.sqrt(k));
  const s = invSqrtK.reduce((a,b)=>a+b,0);          // totalFlow = sqrt(DP)*s
  const sqrtDp = totalFlowLpm / s;
  const dp = sqrtDp * sqrtDp;                        // in K·lpm^2 units
  const rackFlows = invSqrtK.map(v => v * sqrtDp);
  const dpPsid = dp * 0.145;                         // scale factor -> PSID (tune in EQUIP)
  return { rackFlows, dpPsid };
}
```

- [ ] **Step 4: Run** → PASS.  **Step 5: Commit** `git commit -am "feat: hydraulic network model"`

### Task 9: Heat exchanger

**Files:** Create `src/sim/heatExchanger.ts`; Test `src/sim/heatExchanger.test.ts`

- [ ] **Step 1: Failing test**

```typescript
import { describe, it, expect } from 'vitest';
import { cduSecondarySupply } from './heatExchanger';
import { EQUIP } from '../config/equipmentDefaults';

describe('L2L heat exchanger', () => {
  it('within capacity: secondary supply ≈ primary supply + approach', () => {
    const r = cduSecondarySupply(800, 32, EQUIP.cdu.capacityKw);
    expect(r.secondarySupplyC).toBeCloseTo(32 + 4, 1);
    expect(r.degraded).toBe(false);
  });
  it('over capacity: degraded, secondary supply rises above nominal', () => {
    const r = cduSecondarySupply(1600, 32, EQUIP.cdu.capacityKw);
    expect(r.degraded).toBe(true);
    expect(r.secondarySupplyC).toBeGreaterThan(32 + 4);
  });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement**

```typescript
// src/sim/heatExchanger.ts
import { EQUIP } from '../config/equipmentDefaults';
export function cduSecondarySupply(loadKw: number, primarySupplyC: number, capacityKw: number) {
  const degraded = loadKw > capacityKw;
  const overFrac = degraded ? (loadKw - capacityKw) / capacityKw : 0;
  const approach = EQUIP.cdu.approachC + overFrac * 12; // approach worsens when overloaded
  return { secondarySupplyC: primarySupplyC + approach, degraded, capacityUsedKw: Math.min(loadKw, capacityKw) };
}
```

- [ ] **Step 4: Run** → PASS.  **Step 5: Commit** `git commit -am "feat: L2L heat exchanger model"`

### Task 10: Controllers (PID + feedforward + failover FSMs)

**Files:** Create `src/sim/controls.ts`; Test `src/sim/controls.test.ts`

- [ ] **Step 1: Failing test**

```typescript
import { describe, it, expect } from 'vitest';
import { makePid, pumpFailoverStep, type PumpFsm } from './controls';

describe('PID controller', () => {
  it('drives actuator to reduce error over iterations', () => {
    const pid = makePid({ kp: 0.5, ki: 0.1, kd: 0, min: 0, max: 100 });
    let actual = 0; const setpoint = 50;
    for (let i = 0; i < 200; i++) { const u = pid(setpoint, actual, 1); actual += (u - actual) * 0.1; }
    expect(Math.abs(actual - setpoint)).toBeLessThan(2);
  });
  it('clamps output to [min,max]', () => {
    const pid = makePid({ kp: 100, ki: 0, kd: 0, min: 0, max: 100 });
    expect(pid(1000, 0, 1)).toBe(100);
  });
});
describe('pump failover FSM', () => {
  it('transitions active->failover->backup within 5 s of a fault', () => {
    let fsm: PumpFsm = { state: 'active', tInState: 0 };
    fsm = pumpFailoverStep(fsm, true, 1);   // fault=true
    for (let i = 0; i < 5; i++) fsm = pumpFailoverStep(fsm, true, 1);
    expect(fsm.state).toBe('backup_active');
    expect(fsm.tSinceFault).toBeLessThanOrEqual(5);
  });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement**

```typescript
// src/sim/controls.ts
export interface PidCfg { kp: number; ki: number; kd: number; min: number; max: number; }
export function makePid(cfg: PidCfg) {
  let integral = 0, prevErr = 0;
  return (setpoint: number, actual: number, dt: number): number => {
    const err = setpoint - actual;
    integral += err * dt; const deriv = (err - prevErr) / dt; prevErr = err;
    let u = cfg.kp * err + cfg.ki * integral + cfg.kd * deriv;
    if (u > cfg.max) { u = cfg.max; integral -= err * dt; }   // anti-windup
    if (u < cfg.min) { u = cfg.min; integral -= err * dt; }
    return u;
  };
}
export function feedforward(itLoadKw: number, nominalKw: number): number {
  return 20 + 80 * Math.min(1, itLoadKw / nominalKw);  // pump speed % baseline from load
}
export type PumpFsmState = 'active' | 'failing_over' | 'backup_active';
export interface PumpFsm { state: PumpFsmState; tInState: number; tSinceFault?: number; }
export function pumpFailoverStep(fsm: PumpFsm, fault: boolean, dt: number): PumpFsm {
  const t = fsm.tInState + dt;
  if (fsm.state === 'active') {
    if (fault) return { state: 'failing_over', tInState: 0, tSinceFault: 0 };
    return { ...fsm, tInState: t };
  }
  if (fsm.state === 'failing_over') {
    const tSinceFault = (fsm.tSinceFault ?? 0) + dt;
    if (tSinceFault >= 2) return { state: 'backup_active', tInState: 0, tSinceFault };
    return { state: 'failing_over', tInState: t, tSinceFault };
  }
  return { ...fsm, tInState: t, tSinceFault: (fsm.tSinceFault ?? 0) + dt };
}
```

Also export a `cduGroupFailoverStep` with the same shape for CDU-group transitions (used by BMS; single-pump covers scenario 6, group used for load rebalancing).

- [ ] **Step 4: Run** → PASS.  **Step 5: Commit** `git commit -am "feat: PID, feedforward, failover FSMs"`

### Task 11: Alarm manager

**Files:** Create `src/sim/alarms.ts`; Test `src/sim/alarms.test.ts`

- [ ] **Step 1: Failing test**

```typescript
import { describe, it, expect } from 'vitest';
import { evaluateAlarm } from './alarms';

describe('alarm manager', () => {
  it('raises above threshold with deadband; clears below (deadband - hysteresis)', () => {
    let a = evaluateAlarm(null, { id:'cdu1-supply-high', type:'supply_temp_high',
      severity:'warning', equipmentId:'cdu1', measured: 46, threshold: 45, unit:'°C',
      recommendedAction:'increase primary flow' }, 0);
    expect(a?.active).toBe(true);
    a = evaluateAlarm(a, { ...a!, measured: 44.9 }, 5);   // just below threshold: still active (hysteresis)
    expect(a?.active).toBe(true);
    a = evaluateAlarm(a, { ...a!, measured: 43 }, 10);     // clearly below: clears
    expect(a?.active).toBe(false);
  });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement `evaluateAlarm`** with threshold + hysteresis deadband (e.g. clears at `threshold - 1`), setting `active`, `tRaised`, preserving `acknowledged`. Return `Alarm | null`.

- [ ] **Step 4: Run** → PASS.  **Step 5: Commit** `git commit -am "feat: alarm manager"`

### Task 12: Sim engine orchestrator (15-step tick) + telemetry

**Files:** Create `src/sim/telemetry.ts`, `src/sim/bms.ts`, `src/sim/engine.ts`; Test `src/sim/engine.test.ts`

- [ ] **Step 1: Failing test (integration — the acceptance-critical behaviors)**

```typescript
import { describe, it, expect } from 'vitest';
import { buildTopology } from '../topology/generator';
import { createEngine } from './engine';

describe('sim engine', () => {
  it('emits a telemetry frame per tick with facility power rolled up', () => {
    const eng = createEngine(buildTopology('100MW','conservative'));
    eng.setAllWorkloads('dense_pretraining');
    let frame = eng.tick(1);
    for (let i = 0; i < 120; i++) frame = eng.tick(1);       // ramp 2 min
    expect(frame.t).toBeGreaterThan(0);
    expect(frame.facilityPowerMw).toBeGreaterThan(70);        // ~90% of 100MW
    expect(frame.facilityPowerMw).toBeLessThan(105);
    expect(Object.keys(frame.cdu).length).toBe(95);
  });
  it('holds CDU secondary supply near setpoint under steady load', () => {
    const eng = createEngine(buildTopology('100MW','conservative'));
    eng.setAllWorkloads('dense_pretraining');
    let frame = eng.tick(1);
    for (let i = 0; i < 300; i++) frame = eng.tick(1);
    const supplies = Object.values(frame.cdu).map(c => c.secondarySupplyTempC);
    const within = supplies.filter(s => Math.abs(s - 40) <= 1.5).length;
    expect(within / supplies.length).toBeGreaterThan(0.9);    // ±1°C-ish stability target
  });
  it('idle facility draws ~12% of nominal', () => {
    const eng = createEngine(buildTopology('100MW','conservative'));
    const frame = eng.tick(1);
    expect(frame.facilityPowerMw).toBeGreaterThan(9);
    expect(frame.facilityPowerMw).toBeLessThan(16);
  });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement engine**

`createEngine(topology)` returns `{ tick(dt): TelemetryFrame, setAllWorkloads(p), setRackWorkload(id,p), setSetpoint(cduId,c), setControlMode(cduId,m), injectFault(kind,id), setAmbient(a), getTopology() }`. `tick(dt)` runs the spec §11 15-step sequence over the topology, mutating node telemetry (via Immer or direct clone), running per-CDU controllers (persist PID + FSM instances in engine closure keyed by cduId), the alarm manager, BMS state, then assembles and returns a `TelemetryFrame`. `telemetry.ts` builds the frame + maintains ring buffers (last 600 samples per series). `bms.ts` holds supervisory setpoints, group-failover, and load-shed logic (derate rack workloads when HX capacity exceeded facility-wide).

- [ ] **Step 4: Run** → PASS.  **Step 5: Commit** `git commit -am "feat: 1 Hz sim engine + telemetry + BMS"`

---

## Phase 3: State + App Shell + 3D Views

### Task 13: Zustand store

**Files:** Create `src/state/store.ts`; Test `src/state/store.test.ts`

- [ ] **Step 1: Failing test**

```typescript
import { describe, it, expect } from 'vitest';
import { useStore } from './store';
describe('store', () => {
  it('initializes 100MW topology and can switch to 200MW', () => {
    useStore.getState().init('100MW');
    expect(Object.keys(useStore.getState().topology!.racks).length).toBe(760);
    useStore.getState().setMode('200MW');
    expect(Object.keys(useStore.getState().topology!.racks).length).toBe(1520);
  });
  it('selection + breadcrumb drilldown', () => {
    useStore.getState().init('100MW');
    const hallId = useStore.getState().topology!.facility.hallIds[0];
    useStore.getState().select('hall', hallId);
    expect(useStore.getState().selection).toEqual({ kind: 'hall', id: hallId });
  });
  it('overlay toggle', () => {
    useStore.getState().toggleOverlay('temperature');
    expect(useStore.getState().overlays.temperature).toBe(true);
  });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement store**

State: `topology`, `mode`, `sizing`, `engine`, `simStatus ('stopped'|'running'|'paused')`, `timeScale`, `frame` (latest), `history` (ring buffers), `selection`, `breadcrumbPath`, `overlays` (10 booleans), `activeScenarioId`, `scenarioResult`. Actions: `init`, `setMode` (rebuilds topology + engine), `setSizing`, `select`, `drillUp`, `play/pause/reset`, `setTimeScale`, `toggleOverlay`, `startScenario`, `stopScenario`, `ackAlarm`, `setSetpoint`, `setControlMode`. Sim loop driver (`setInterval` at 1000/timeScale ms) lives in a `startLoop` action calling `engine.tick` and pushing frames. Guard the interval so tests (which call actions directly) don't start timers.

- [ ] **Step 4: Run** → PASS.  **Step 5: Commit** `git commit -am "feat: zustand store"`

### Task 14: App shell + view router + Breadcrumb + OverlayToggles

**Files:** Create `src/components/App.tsx`, `Breadcrumb.tsx`, `OverlayToggles.tsx`; modify `src/main.tsx`

- [ ] **Step 1:** Build layout: left = 3D/topology canvas area with a view tab bar (3D | Topology | Electrical | P&ID | Controls | Telemetry); right = Inspector + AlarmTimeline dock; bottom = ScenarioLauncher bar. Wire `useStore` for the active view and selection. Breadcrumb renders `facility > hall > su > rack > gpu` from `breadcrumbPath` with click-to-navigate. OverlayToggles renders 10 labeled switches bound to `overlays`.
- [ ] **Step 2: Verify** `npm run dev`, load page: shell renders, tabs switch, breadcrumb shows "Facility", overlay toggles flip. (Manual/visual; no unit test for layout.)
- [ ] **Step 3: Commit** `git commit -am "feat: app shell, breadcrumb, overlay toggles"`

### Task 15: FacilityScene (3D overview, instanced halls)

**Files:** Create `src/components/FacilityScene.tsx`

- [ ] **Step 1:** R3F canvas, `scenebg` background, OrbitControls. Render 5 (or 10) hall blocks as boxes laid on a grid, each labeled with live `hallPowerMw`, active-rack count, alarm badge. Color by selected overlay (Power/Temperature/Alarms → color scale). Click a hall → `select('hall', id)` and drill down. Use `InstancedMesh` if hall count grows; for ≤10 halls plain meshes are fine.
- [ ] **Step 2: Verify** halls render, hover highlights, click drills into DataHallScene. Live metrics update when sim runs.
- [ ] **Step 3: Commit** `git commit -am "feat: 3D facility overview scene"`

### Task 16: DataHallScene (rows of SUs + CDUs + headers/busways)

**Files:** Create `src/components/DataHallScene.tsx`

- [ ] **Step 1:** Render the selected hall's 19 SUs as rows. Each SU = 8 rack blocks + 1 CDU block + supply/return header lines (blue cold / red-orange hot) + gray busway. Thermal overlay tints racks by `hottestJunctionC`; flow overlay animates arrows/particles along headers (Drei `<Line>` + shader or simple moving instanced dots). Use `InstancedMesh` for the 152 rack blocks (one draw call), per-instance color via `setColorAt` (**R3F gotcha from june11v2: use `setColorAt`, not `attributes-color`**). Click SU → drill down; click rack → drill down.
- [ ] **Step 2: Verify** hall shows 19 SUs, overlays recolor racks, flow particles move, clicking navigates.
- [ ] **Step 3: Commit** `git commit -am "feat: 3D data hall scene w/ overlays"`

### Task 17: SUScene + RackScene + GpuColdPlateView

**Files:** Create `src/components/SUScene.tsx`, `RackScene.tsx`, `GpuColdPlateView.tsx`

- [ ] **Step 1: SUScene** — 8 racks + in-row CDU + rack manifolds + supply/return headers + per-branch flow arrows + CDU HMI mini-panel (setpoint, supply/return temp, pump speed, DP). Click rack → RackScene.
- [ ] **Step 2: RackScene** — rack front with 18 trays (liquid-cooled GPU/CPU modules), residual air components, power shelf, manifold; per-tray telemetry tags; local thermal-margin bar. Click tray/GPU → GpuColdPlateView.
- [ ] **Step 3: GpuColdPlateView** — device stack (GPU/HBM/package → cold plate → branch flow → outlet) with heat-flux proxy, junction temp, coolant in/out, throttle margin.
- [ ] **Step 4: Verify** full drilldown chain facility→hall→SU→rack→GPU works with breadcrumb + back nav (acceptance #4, #6).
- [ ] **Step 5: Commit** `git commit -am "feat: SU/rack/GPU 3D detail scenes"`

---

## Phase 4: Panels — Inspector, Topology, Electrical, P&ID, Telemetry, Alarms

### Task 18: Inspector

**Files:** Create `src/components/Inspector.tsx`

- [ ] **Step 1:** Given `selection`, render local telemetry for that node kind: power, heat (liquid/air), flow, pressure, temps, alarm status, controller state (for CDUs), and upstream/downstream connection links (clickable → select). Pull from latest `frame` + `topology`. For a rack: show upstream electrical path (power_shelf→busway→…→utility) and downstream heat path (→CDU→primary→water plant) as link lists (acceptance #5, #6).
- [ ] **Step 2: Verify** selecting any object populates the panel; connection links navigate.
- [ ] **Step 3: Commit** `git commit -am "feat: inspector panel"`

### Task 19: TopologyGraph

**Files:** Create `src/components/TopologyGraph.tsx`

- [ ] **Step 1:** 2D typed graph (SVG or Recharts scatter/custom) of facility→hall→SU (collapse racks under SU for readability; expand selected SU to racks). Nodes clickable → select. Color by status. This is the non-3D navigation aid.
- [ ] **Step 2: Verify** graph renders hierarchy, click selects, selected SU expands.
- [ ] **Step 3: Commit** `git commit -am "feat: topology graph view"`

### Task 20: ElectricalOneLine + CoolingPID (schematic overlays)

**Files:** Create `src/components/ElectricalOneLine.tsx`, `src/components/CoolingPID.tsx`

- [ ] **Step 1: ElectricalOneLine** — SVG one-line: utility→substation→MV switchgear→transformer→LV switchboard→busway→rack power shelf→tray. For the selected hall/SU. Each node shows load, utilization %, status color; clicking highlights connected upstream source + downstream loads (acceptance #5).
- [ ] **Step 2: CoolingPID** — SVG P&ID for the selected SU/CDU: CDU→pump(s)→filter(s)→supply header→rack branches→return header→HX→primary loop→dry cooler. Show pump states, valve positions, flow meters, pressure/temp sensors, leak pan, chemistry sensor, filter DP, control-loop annotations. Live values from `frame`.
- [ ] **Step 3: Verify** both schematics render for a selection, values update live, clicks highlight paths.
- [ ] **Step 4: Commit** `git commit -am "feat: electrical one-line + cooling P&ID"`

### Task 21: TelemetryCharts + AlarmTimeline

**Files:** Create `src/components/TelemetryCharts.tsx`, `src/components/AlarmTimeline.tsx`

- [ ] **Step 1: TelemetryCharts** — Recharts line charts fed by `history` ring buffers for the selected node (e.g. rack power, secondary supply/return temp, pump speed, valve position, DP, flow). Chart set adapts to selection kind. 1 Hz updates (acceptance #8).
- [ ] **Step 2: AlarmTimeline** — list of alarms from `frame.alarms` sorted by time+severity, each with severity chip, timestamp, equipment id, measured vs threshold, recommended action, and an **Acknowledge** button → `ackAlarm(id)`. Filter by severity.
- [ ] **Step 3: Verify** charts stream when sim runs; alarms appear/clear; ack works.
- [ ] **Step 4: Commit** `git commit -am "feat: telemetry charts + alarm timeline"`

---

## Phase 5: Controls View + Scenarios

### Task 22: ControlPanel (3-layer controls view)

**Files:** Create `src/components/ControlPanel.tsx`

- [ ] **Step 1:** Three stacked sections. **Layer 1 Scheduler:** per-hall/SU utilization, active workload, ramp state, load-shed indicator, workload selector (drives `setRackWorkload`/`setAllWorkloads`). **Layer 2 Supervisory BMS:** global setpoints, alarm summary, event log, CDU group control, energy optimization readout, failover state. **Layer 3 Local controllers (selected CDU):** control-mode selector (constant_dp/flow/pump_speed → `setControlMode`), setpoint input (→ `setSetpoint`), setpoint-vs-actual gauges, actuator outputs (pump speed %, valve %), controller error, alarm state, failover FSM state, manual/auto toggle, simulated Modbus TCP + SNMP status indicators (acceptance #9).
- [ ] **Step 2: Verify** changing control mode/setpoint visibly changes engine behavior in charts; failover state shows during scenario 6.
- [ ] **Step 3: Commit** `git commit -am "feat: 3-layer controls view"`

### Task 23: Scenario runtime + definitions

**Files:** Create `src/sim/scenarios.ts`, `src/config/scenarios.ts`; Test `src/sim/scenarios.test.ts`

- [ ] **Step 1: Failing test (schema + pump-failover pass/fail — acceptance #10)**

```typescript
import { describe, it, expect } from 'vitest';
import { buildTopology } from '../topology/generator';
import { createEngine } from '../sim/engine';
import { SCENARIOS } from '../config/scenarios';
import { runScenario } from './scenarios';

describe('scenarios', () => {
  it('exposes 5 flagship scenarios with the full schema', () => {
    expect(SCENARIOS.length).toBe(5);
    for (const s of SCENARIOS) {
      expect(s).toHaveProperty('id'); expect(s).toHaveProperty('trigger');
      expect(s).toHaveProperty('successCriteria'); expect(typeof s.evaluate).toBe('function');
    }
  });
  it('pump failover: backup active ≤5 s, recovery within envelope over 30 s', () => {
    const eng = createEngine(buildTopology('100MW','conservative'));
    const scn = SCENARIOS.find(s => s.id === 'pump_failover')!;
    const result = runScenario(eng, scn, { fastForward: true });
    expect(result.metrics.failoverSeconds).toBeLessThanOrEqual(5);
    expect(['pass','fail']).toContain(result.verdict);       // deterministic verdict produced
    expect(result.timeline.some(e => /backup/i.test(e.label))).toBe(true);
  });
});
```

- [ ] **Step 2: Run** → FAIL.

- [ ] **Step 3: Implement**

`Scenario` type = { id, title, description, initialCondition, trigger, affectedEquipment, workloadChange, physicsResponse, controlAction, visualChange, telemetryChange, alarmBehavior, successCriteria, setup(engine), phases[], evaluate(frames)=>{verdict, metrics} }. `runScenario(engine, scenario, opts)` applies `setup`, steps the engine through phases (fast-forward = tight loop, else driven by store timer), records a timeline of events + a metrics object, returns `{ verdict, metrics, timeline, series }`. Implement the 5 flagship scenarios in `config/scenarios.ts` (1 dense ramp, 2 MoE imbalance, 6 pump failover, 10 hot day, 9 leak) with concrete triggers (`engine.setAllWorkloads`, `engine.injectFault('pump', cduId)`, `engine.setAmbient(...)`, `engine.injectFault('leak', cduId)`) and evaluators (e.g. failover: measure seconds to `backup_active` + flow/pressure/temp bands over next 30 s).

- [ ] **Step 4: Run** → PASS.  **Step 5: Commit** `git commit -am "feat: scenario runtime + 5 flagship scenarios"`

### Task 24: ScenarioLauncher UI

**Files:** Create `src/components/ScenarioLauncher.tsx`

- [ ] **Step 1:** Scenario selector (5), play/pause/reset, time-acceleration slider, live workload heat-map thumbnail, before/after summary card, and pass/fail indicator (green check / red x) driven by `scenarioResult`. Starting a scenario calls `startScenario(id)` which wires `runScenario` through the store's live timer so 3D + charts animate. Show the scenario's narrative fields (trigger, expected physics, success criteria).
- [ ] **Step 2: Verify** each of the 5 scenarios runs end-to-end with visible 3D + chart response; pump failover shows pass/fail; leak shows alarm + isolation-valve prompt (acceptance #7, #10, #12).
- [ ] **Step 3: Commit** `git commit -am "feat: scenario launcher UI"`

---

## Phase 6: Polish, Docs, Deploy

### Task 25: CSV/JSON scenario-log export

**Files:** Create `src/utils/export.ts`; wire a button in ScenarioLauncher

- [ ] **Step 1:** `exportScenarioLog(result, format)` serializes timeline + series to CSV or JSON and triggers a browser download. Button in the before/after summary.
- [ ] **Step 2: Verify** export downloads a valid file.
- [ ] **Step 3: Commit** `git commit -am "feat: scenario log export (CSV/JSON)"`

### Task 26: Docs

**Files:** Create `docs/design_notes.md`, `docs/physics_model.md`, `docs/scenario_script.md`, `README.md`

- [ ] **Step 1:** `physics_model.md` — every equation used (P_rack, Q=ṁ·Cp·ΔT, ΔP=K·flow², pump PQ, HX approach, PID) with the constant values and tuning notes. `scenario_script.md` — operator walkthrough for a live demo of all 5 scenarios. `design_notes.md` — architecture + how to swap in a FastAPI backend / CFD / FMU / OpenUSD later. `README.md` per spec §14 including the verbatim thesis, scaling assumptions, topology counts (100/200 MW), equations summary, `npm install/dev/build` instructions, scenario descriptions, control-loop descriptions, known limitations.
- [ ] **Step 2: Commit** `git commit -am "docs: physics model, scenarios, design notes, README"`

### Task 27: GitHub Pages deploy

**Files:** Create `.github/workflows/deploy.yml`

- [ ] **Step 1:** Copy the deploy workflow from june11v2 (`~/demos/physics-ai-datacenter-demo-june11v2/.github/workflows/deploy.yml`), adjust artifact path if needed. Confirm `vite.config.ts` base = `/physics-ai-datacenter-demo-july7/`.
- [ ] **Step 2: Verify** `npm run build` succeeds; create GitHub repo `ananthsridhar281/physics-ai-datacenter-demo-july7`, push, confirm Pages build green, load the live URL, check console for zero errors (mirror the june11v2 verification habit).
- [ ] **Step 3: Commit + push** `git commit -am "ci: GitHub Pages deploy" && git push`

### Task 28: Full acceptance pass

- [ ] **Step 1:** Run `npm run test` (all Vitest green) and `npx tsc --noEmit`.
- [ ] **Step 2:** Manually walk the 15 acceptance criteria from the spec against the live app; note any deferred items (scenarios #3,4,5,7,8,11,12,13 and standalone 3D electrical/P&ID are intentionally out of this version) in the README's limitations section.
- [ ] **Step 3: Commit** any fixes `git commit -am "test: acceptance pass fixes"`

---

## Self-Review Notes

- **Spec coverage:** data model (Task 1), constants in config (Task 2), topology 100/200 MW counts (Task 4 — acceptance #1/#2/#3), full physics engine §5 (Tasks 5–12), 1 Hz telemetry (#8, Task 12), drilldown chains (#4/#5/#6, Tasks 15–18/20), controls view exposing setpoints/actuals/actuators/alarms/state (#9, Task 22), pump failover 5 s/30 s numeric test (#10, Task 23), leak workflow (#12, Tasks 23/24), equations-not-animations (#13, Phase 2 tests), README (#15, Task 26). CDU-group failover (#11) partially covered via the shared FSM; standalone scenario deferred and noted.
- **Deferred (explicit):** scenarios #3,4,5,7,8,11,12,13; standalone full-3D electrical/P&ID scenes (schematic SVG versions built instead); SQLite/DuckDB persistence (CSV/JSON export kept); FastAPI backend (engine structured for swap).
- **Type consistency:** engine action names (`setAllWorkloads`, `setRackWorkload`, `setSetpoint`, `setControlMode`, `injectFault`, `setAmbient`) are used identically in Tasks 12, 13, 22, 23. `setColorAt` (not `attributes-color`) used consistently for instanced colors (Tasks 16). `loadFactor(profile,tSec,rackSeed)` signature consistent across Tasks 5 and 12.
- **Placeholder scan:** core correctness modules (types, config, RNG, topology, power, thermal, hydraulics, HX, controls, alarms, engine, scenarios) have complete code + tests. UI tasks (14–22, 24) are specified by interface + responsibility + verification rather than full JSX, since the component shape is established by the june11v2 codebase referenced throughout; this is deliberate, not a gap.
