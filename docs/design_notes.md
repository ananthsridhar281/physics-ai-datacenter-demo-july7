# Design Notes

Architecture decisions, trade-offs, and extension paths for the Physics AI
Data-Centre Digital Twin.

---

## 1. Architecture Overview

### Client-side TypeScript engine

The simulation engine (`src/sim/`) is a pure TypeScript module that runs
entirely in the browser.  There is no backend service.  The engine is
deterministic: given the same topology, the same sequence of `tick(dt)` calls
and the same fault/workload mutations produces identical output.

This mirrors what a production digital-twin backend would expose — but the
computation is local.  The interface boundary (`src/sim/engine.ts → Engine`)
is designed to be drop-in replaceable with a WebSocket-streaming backend (see
§5 below).

### Zustand state store

`src/state/store.ts` holds all application state: the active topology, the
current telemetry frame, the history ring buffer, scenario state, overlays, and
navigation breadcrumbs.

The engine is stored as a reference in the Zustand store and called from
`tickOnce(dt)` inside a `setInterval` loop.  React components subscribe to
slices of the store and re-render only when their slice changes.

### React Three Fiber (R3F) 3D views

The 3D views (`FacilityScene`, `DataHallScene`, `SUScene`, `RackScene`,
`GpuColdPlateView`) use `@react-three/fiber` and `@react-three/drei`.
`THREE.InstancedMesh` is used for racks and GPUs to keep draw-call counts low
at facility scale (760 racks / 54 720 GPUs for 100 MW).

Level-of-detail (LOD) is implicit: the user drills down from Facility → Hall
→ SU → Rack → GPU; each level renders only the entities at that scope.

### 1 Hz tick loop

The simulation advances at 1 Hz wall-clock (adjustable to 2×, 5×, 10× via
time-scale multiplier).  Each `tick(dt=1)` call:

1. Computes per-rack load factors and power splits.
2. Solves per-SU hydraulics (parallel-branch equal-DP).
3. Runs CDU PID + feedforward + pump failover FSM.
4. Applies L2L HX model and ambient coupling.
5. Computes per-rack thermal (junction temp, throttle margin).
6. Rolls up electrical tree with 2 % per-level distribution loss.
7. Evaluates alarms with hysteresis.
8. Steps the BMS supervisory state.
9. Assembles and records a `TelemetryFrame`.

---

## 2. Why Client-Side?

The primary constraint was zero-infrastructure deployment: the demo must be
hostable as a GitHub Pages static site with no server costs, no auth, and no
ops overhead.

A backend would add value for:
- Persistent scenario databases (SQLite / DuckDB).
- High-fidelity CFD or FMU models that are too expensive for a browser.
- Multi-user collaboration / shared state.
- Real-facility sensor ingestion (MQTT / InfluxDB).

None of these are needed for a convincing demo of the physics and control
concepts.

---

## 3. The Engine Interface Boundary

`src/sim/engine.ts` exports the `Engine` interface:

```typescript
export interface Engine {
  tick(dt: number): TelemetryFrame;
  setAllWorkloads(p: WorkloadProfile): void;
  setRackWorkload(id: string, p: WorkloadProfile): void;
  setSetpoint(cduId: string, c: number): void;
  setControlMode(cduId: string, m: ControlMode): void;
  injectFault(kind: FaultKind, id: string): void;
  clearFault(kind: FaultKind, id: string): void;
  setAmbient(a: Partial<AmbientConditions>): void;
  getTopology(): Topology;
  getHistory(): HistorySeries;
}
```

To swap in a FastAPI + WebSocket backend:

1. Implement a `RemoteEngine` class that satisfies `Engine`.
2. `tick()` sends a `POST /tick` or reads a WebSocket frame and returns the
   response as a `TelemetryFrame`.
3. Mutation methods (`setSetpoint`, `injectFault`, etc.) send corresponding
   HTTP or WebSocket commands.
4. The rest of the application — Zustand store, React components — is
   unchanged.

---

## 4. How to Plug in CFD / FMU Models

The `cduSecondarySupply` function in `src/sim/heatExchanger.ts` and the
`loadFactor` function in `src/sim/workloads.ts` are the two primary sub-models.

- **CFD replacement:** Replace `cduSecondarySupply` with a call to a
  pre-computed CFD surrogate (a polynomial or neural-network ROM) that maps
  `{loadKw, primarySupplyC, flowLpm}` → `{supplyC, degraded}`.  The ROM can
  run client-side (ONNX.js / tfjs) or be served by a FastAPI endpoint.

- **FMU replacement:** An FMI 2.0 co-simulation FMU for the hydraulic network
  or the CDU thermal model can replace `solveSuFlow` and `cduSecondarySupply`
  respectively.  The FMU would be called once per tick via a WASM wrapper or a
  sidecar FastAPI process.

- **OpenUSD / Omniverse rendering:** The `topology` object (facilities, halls,
  SUs, racks, CDUs) maps directly to a scene graph.  Each entity has a
  deterministic ID and a position.  An Omniverse connector could write telemetry
  into USD layer overrides and stream the scene to Omniverse Farm or Isaac Sim
  for photorealistic visualisation.

---

## 5. Deferred Features

The following items were scoped out of this demo and are candidates for future
milestones:

| Item | Notes |
|---|---|
| Scenarios 6–13 | Only 5 flagship scenarios ship (dense_ramp, moe_imbalance, pump_failover, leak_detection, hot_day) |
| Standalone electrical one-line (interactive) | Currently read-only tree view |
| Standalone P&ID (interactive) | Currently read-only P&ID display |
| SQLite / DuckDB persistence | All state is in-memory; cleared on reload |
| Real-facility sensor ingestion | No MQTT / InfluxDB integration |
| Multi-user shared scenarios | Single-user, local only |
| Per-rack flow valves | Flow is solved at SU level; no individual rack throttling |
| Adiabatic pre-cooling model | Ambient coupling is linear; no wet-bulb depression |
| CFD surrogate / FMU integration | Placeholder for future model fidelity |
| Full GPU cold-plate CFD view | Placeholder geometry only |

---

## 6. File Map

```
src/
  config/
    equipmentDefaults.ts   — EQUIP constants (all physics tuning knobs)
    facility100mw.ts       — 100 MW facility config (5 halls, 19 SUs/hall)
    facility200mw.ts       — 200 MW facility config (10 halls, 19 SUs/hall)
    scenarios.ts           — 5 flagship Scenario definitions
  sim/
    workloads.ts           — loadFactor() for 8 profiles
    power.ts               — rackPower() with energy-conserving heat split
    thermal.ts             — lpmToKgPerSec, deltaTFromHeat, junctionTemp
    hydraulics.ts          — branchDp, pumpHead, solveSuFlow
    heatExchanger.ts       — cduSecondarySupply (L2L approach model)
    controls.ts            — makePid, feedforward, pumpFailoverStep FSMs
    alarms.ts              — evaluateAlarm with hysteresis
    bms.ts                 — bmsStep, load-shed, CDU-group FSM
    engine.ts              — createEngine: 15-step 1 Hz tick, rollupElectrical
    telemetry.ts           — buildFrame, makeHistory (600-sample ring buffer)
  topology/
    generator.ts           — deterministic topology build (seed 42)
  state/
    store.ts               — Zustand store, live scenario driver
  components/
    ScenarioLauncher.tsx   — scenario bar + export buttons
    (…other view components)
  utils/
    export.ts              — exportScenarioLog (CSV / JSON download)
    seededRng.ts           — simple seeded PRNG for determinism
  types/
    index.ts               — shared TypeScript types
docs/
  physics_model.md         — all equations with constants
  scenario_script.md       — operator walkthrough for 5 scenarios
  design_notes.md          — this file
README.md
```
