# Physics AI Data-Centre Digital Twin

An interactive, client-side reduced-order digital twin of a 100 / 200 MW AI
factory (GB200 / NVL72-class), built as a static React + TypeScript + Vite SPA.

> **Thesis:**
> This demo treats the AI factory as a coupled cyber-physical control system.
> The workload scheduler, power system, cooling system, CDU controllers,
> hydraulic network, BMS alarms, and facility heat rejection system must be
> coordinated to maintain training throughput and avoid thermal excursions.

---

## Purpose

This demo illustrates how physics-based digital twins can be used to:

- Reason about multi-domain coupling (workloads ↔ power ↔ cooling ↔ hydraulics ↔ alarms).
- Validate control system behaviour (PID, pump failover FSMs, BMS load-shed) before hardware deployment.
- Stress-test operational scenarios (ramp-up, fault injection, ambient excursions) in seconds rather than hours.

The entire simulation runs in the browser — no backend, no API keys, no infrastructure.

---

## Facility Scaling Assumptions

| Mode | Halls | SUs / hall | Racks | GPUs | CDUs | IT Power |
|---|---|---|---|---|---|---|
| 100 MW | 5 | 19 | 760 | 54 720 | 95 | 100.32 MW |
| 200 MW | 10 | 19 | 1 520 | 109 440 | 190 | 200.64 MW |

Topology is generated deterministically (seed 42) by `src/topology/generator.ts`.

- **Scalable Unit (SU):** 8 racks + 1 CDU.
- **Rack:** 72 GPUs, 36 CPUs, 132 kW nominal (115 kW liquid + 17 kW air).
- **CDU:** 1 300 kW L2L capacity, 40 °C secondary setpoint, 4 °C approach.
- **Flow:** 1.5 L/min per kW IT heat; 1 584 L/min per SU (conservative sizing).

---

## Physics Summary

See [`docs/physics_model.md`](docs/physics_model.md) for all equations with
constants and source file references.  Brief summary:

| Model | Equation |
|---|---|
| Rack power | `P = P_idle + lf × (P_nom − P_idle)` |
| Heat split | Liquid / air / aux from load fraction; energy-conserving |
| Coolant ΔT | `ΔT = Q / (ṁ × Cp)` — PG25: ρ = 1030 kg/m³, Cp = 3.8 kJ/(kg·K) |
| Junction temp | `T_j = T_coolant_in + Q_gpu [kW] × 1000 × R_θ` — R_θ = 0.02 K/W |
| Branch ΔP | `ΔP = K × flow²` — K = 0.0025 (LPM²-psid) |
| Pump head | `H = H_max × speed² − K_q × flow²` |
| Parallel branch | Equal-DP solve: `DP = (Q_total / Σ(1/√K_i))²` |
| L2L CDU HX | `T_sec_supply = T_pri_supply + 4 °C` (degrades if overloaded) |
| Ambient coupling | `T_pri = 32 + max(0, T_amb − 25) × 0.6` |
| Electrical | 2 % per-level distribution loss propagated up the tree |
| PID | Kp / Ki / Kd with anti-windup integral back-out |
| Pump FSM | `active → failing_over (2 s) → backup_active` |
| BMS load-shed | Engages at > 20 % degraded CDUs; caps shed at 50 % |
| Alarm hysteresis | Raise at threshold; clear at threshold − 1 |

---

## How to Run

```bash
npm install
npm run dev      # development server at http://localhost:5173
npm run build    # production build → dist/
npm run preview  # preview the production build locally
npm run test     # run the Vitest test suite (42 tests)
```

---

## Views

The app has six views, selectable from the top-right switcher:

| View | Description |
|---|---|
| **3D Facility** | Drill-down from facility → hall → SU → rack → GPU with heat / flow / alarm overlays |
| **Topology Graph** | Force-directed graph of the facility connectivity |
| **Electrical One-Line** | Tree view of the electrical distribution hierarchy with utilisation |
| **Cooling P&ID** | Schematic of the liquid cooling loop: CDU, pump, HX, racks |
| **Controls** | 3-layer control-system view: BMS supervisory / CDU zone / rack-level |
| **Telemetry** | Live time-series charts and alarm timeline |

---

## Scenarios

Five flagship scenarios are available from the Scenario bar at the bottom of
the screen:

### 1. Dense Pre-training Ramp (`dense_ramp`)
All 760 racks simultaneously ramp from idle to dense pre-training at t = 5 s.
Validates that the CDU PID and feedforward keep secondary supply ≤ 42 °C and
throttle margin > 0 throughout.

### 2. MoE Spatial Imbalance (`moe_imbalance`)
Mixture-of-Experts workload creates heterogeneous per-rack heat maps.  The
hottest rack should be > 1 °C above pod average, with positive throttle margin.

### 3. CDU Pump Failover (`pump_failover`)
A primary pump fault is injected on CDU-0 at t = 5 s.  The failover FSM
transitions through `failing_over` (≈ 2 s) to `backup_active`.  Pass criterion:
failover completes within 5 s and secondary supply deviation ≤ 2 °C.

### 4. Leak Detection Response (`leak_detection`)
A leak fault is injected on CDU-0 at t = 5 s.  A critical `leak_detected` alarm
must be raised within 2 s, and CDU-0 secondary flow must remain > 0 (no
collapse).  An operator isolation workflow is presented in the UI.

### 5. Hot Day — Ambient Coupling (`hot_day`)
Outdoor dry-bulb temperature steps from 25 °C to 40 °C in four steps.
Demonstrates how ambient conditions propagate through the primary water plant
(coupling factor 0.6 °C/°C) into CDU secondary supply temperatures.

---

## Control Loop Descriptions

### Rack-level (per-GPU)
The workload profile assigns a load factor to each rack.  The rack power model
splits heat into liquid / air / aux.  Per-rack flow is solved by the parallel-
branch hydraulic model.  Junction temperature and throttle margin are computed
each tick.

### CDU-zone level
Each CDU has three PIDs: temperature (mixing-valve offset), differential
pressure (pump speed), and flow (pump speed).  A feedforward maps IT load
directly to pump speed.  The pump failover FSM runs independently and overrides
pump speed during the transition window.

### BMS supervisory level
The BMS monitors the fraction of degraded CDUs.  When > 20 % are degraded, it
activates load-shed: all heavy workloads are downgraded to `checkpoint` until
the CDUs recover.  A CDU-group failover FSM handles simultaneous multi-CDU
faults.

---

## Known Limitations

- The simulation runs at 1 Hz in the browser; real facilities produce
  millisecond-resolution telemetry.
- The hydraulic model solves a steady-state equal-DP problem each tick;
  transient surge / water-hammer effects are not modelled.
- Per-rack flow valves do not exist; flow is controlled at SU granularity.
- The L2L HX model uses a fixed approach temperature (4 °C) plus a linear
  overload penalty; a full NTU-ε model is not implemented.
- Adiabatic pre-cooling and wet-bulb effects are not included.
- All state is in-memory; there is no persistent storage.
- Five scenarios are implemented; the full spec called for thirteen.

---

## How to Extend

### Swap in a FastAPI + WebSocket backend

The `Engine` interface (`src/sim/engine.ts`) is the seam.  Implement a
`RemoteEngine` that satisfies the same interface, with `tick()` sending a
WebSocket frame and mutation methods posting HTTP requests.  The rest of the
application is unchanged.

```typescript
// Example stub
class RemoteEngine implements Engine {
  async tick(dt: number): Promise<TelemetryFrame> {
    const resp = await fetch('/api/tick', { method: 'POST', body: JSON.stringify({ dt }) });
    return resp.json();
  }
  // …other methods delegate to REST endpoints
}
```

### Plug in a CFD surrogate or FMU

Replace `cduSecondarySupply` in `src/sim/heatExchanger.ts` with a call to a
neural-network ROM (ONNX.js / tfjs) or an FMI 2.0 co-simulation FMU running
in a WASM wrapper.  The function signature `(loadKw, primarySupplyC, capacityKw)
→ { secondarySupplyC, degraded, capacityUsedKw }` is the only contract.

### OpenUSD / Omniverse rendering

Each topology entity has a deterministic ID and a position.  An Omniverse
connector can write telemetry updates as USD layer overrides and stream the
scene to Omniverse Farm or Isaac Sim for photorealistic, real-time
visualisation.

---

## Documentation

- [`docs/physics_model.md`](docs/physics_model.md) — All equations, constants, and source locations.
- [`docs/scenario_script.md`](docs/scenario_script.md) — Operator walkthrough for live demos.
- [`docs/design_notes.md`](docs/design_notes.md) — Architecture decisions and extension paths.
