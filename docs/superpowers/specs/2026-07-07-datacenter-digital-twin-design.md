# Data Center Demo — July 7: AI Factory Operational Digital Twin

**Date:** 2026-07-07
**Status:** Approved design
**Location:** `~/demos/physics-ai-datacenter-demo-july7`

## Thesis

> Modern AI factories are not just high-power data centers; they are megawatt-scale coupled
> control systems where workload scheduling, power delivery, liquid cooling, hydraulic control,
> alarms, failover, and BMS integration interact continuously.

This demo treats the AI factory as a coupled cyber-physical control system. The workload
scheduler, power system, cooling system, CDU controllers, hydraulic network, BMS alarms, and
facility heat rejection must be coordinated to maintain training throughput and avoid thermal
excursions.

Original prototype — no NVIDIA UI, logos, proprietary assets, or confidential drawings.

## Product goal

Browser-based interactive digital twin of a modern NVIDIA-scale AI factory. The user navigates
the full hierarchy and, clicking any object, sees its local power, heat load, coolant flow,
pressure, temperature, alarm status, controller state, and upstream/downstream connections:

```
grid → substation → MV distribution → power blocks → data halls → rows → scalable units
     → racks → compute trays → GPUs/CPUs/cold plates → rack manifolds → secondary loop
     → in-row CDU → facility primary loop → pumps / heat rejection (dry cooler / tower)
```

The facility behaves like a control system: workloads create time-varying heat → heat drives
coolant flow/pressure requirements → CDUs regulate secondary supply temp / DP / flow → the
facility water plant rejects heat → BMS/controls manage setpoints, alarms, failover, degraded
operation.

## Key decisions (locked)

1. **Architecture — client-side TypeScript simulation.** No backend. The reduced-order physics
   engine is a pure-TS module running a deterministic 1 Hz tick loop (with time acceleration +
   fast-forward). Structured to mirror the spec's `/backend/simulation` layout so a FastAPI
   backend can be swapped in later without touching the UI. Rationale: matches the existing demo
   series, deploys to GitHub Pages, works offline in a live pitch, zero infra.
2. **Scope — strong vertical slice.** Full facility→hall→SU→rack→GPU drilldown; 3D + topology +
   telemetry + alarms + controls views; 5 flagship scenarios. Polished and demo-ready
   end-to-end, extensible to the remaining scenarios/views.
3. **Fidelity — LOD with real numbers.** Exact counts live in the data model and all aggregate
   metrics; 3D uses level-of-detail instancing, fully detailing only the selected hall/SU/rack.

## Tech stack

React 18 + TypeScript + Vite 5 + Three.js / React Three Fiber / Drei + Zustand + Immer +
Recharts + Framer Motion + lucide-react. Tailwind for styling. Static build → GitHub Pages.
(Same toolchain as `physics-ai-datacenter-demo-june11v2`.)

## Visual design

Serious engineering / operational-twin aesthetic, light theme:
- App bg `#F7F8FA`, scene bg `#EDF1F6`, brand `#0066FF`, fonts Inter + Space Grotesk.
- Equipment white/gray/black; **blue** cold secondary supply; **red/orange** hot return;
  **gray/black** electrical busways; translucent thermal overlays.
- Status: **green** normal, **amber** warning, **red** fault. No cartoonish icons, no flashy
  gradients except the optional thermal overlay.

## Repository structure

```
/src
  /sim
    power.ts          # workload → rack power, heat split (liquid/air/aux)
    workloads.ts      # 7 workload profiles, load-factor generators over time
    thermal.ts        # Q = ṁ·Cp·ΔT, thermal RC, junction-temp estimate
    hydraulics.ts     # ΔP = K·flow², pump PQ curve, branch flow distribution
    heatExchanger.ts  # L2L HX: approach model, capacity clamp, degraded mode
    controls.ts       # PID (DP, supply temp), feedforward, pump/CDU failover FSMs
    alarms.ts         # threshold/deadband/delay/ack alarm manager
    scenarios.ts      # scenario runtime: triggers, phases, pass/fail evaluation
    bms.ts            # supervisory state, setpoint manager, failover/load-shed
    telemetry.ts      # frame assembly + ring buffers
    engine.ts         # 1 Hz orchestrator: runs the tick sequence (§ Simulation loop)
  /config
    facility100mw.ts  # 5 halls / 95 SUs / 760 racks / 54,720 GPUs / 95 CDUs
    facility200mw.ts  # 10 halls / 190 SUs / 1,520 racks / 109,440 GPUs / 190 CDUs
    equipmentDefaults.ts  # rack/SU/CDU/coolant/flow constants
    scenarios.ts      # 5 flagship scenario definitions (schema shared with deferred 8)
  /topology
    generator.ts      # deterministic (seeded) build of the full typed graph
  /state
    store.ts          # Zustand: selection, breadcrumb, sim status, telemetry, overlays
  /types              # typed hierarchy (facility, electrical, cooling, compute, controls)
  /components
    FacilityScene.tsx DataHallScene.tsx SUScene.tsx RackScene.tsx GpuColdPlateView.tsx
    TopologyGraph.tsx TelemetryCharts.tsx AlarmTimeline.tsx
    ControlPanel.tsx ScenarioLauncher.tsx Inspector.tsx Breadcrumb.tsx
    OverlayToggles.tsx ElectricalOneLine.tsx CoolingPID.tsx
  /utils
/docs
  design_notes.md physics_model.md scenario_script.md
README.md
```

## Data model (typed hierarchy)

Full hierarchy per the source spec §4: `Facility → DataHall → ScalableUnit → Rack →
ComputeTray → GPU`, plus `CoolingLoop / CDU / pumps / valves / filters / sensors /
leak_detectors / expansion_tanks / dry_coolers`, the `Electrical` chain (UtilityInterconnect →
Substation → MVSwitchgear → Transformer → LVSwitchboard → Busway → RackPowerShelf →
ServerPowerRail), and `BMS/Controls` (BMS node, local CDU controllers, hall supervisory
controller, scheduler interface, alarm manager, setpoint/failover/load-shed managers,
telemetry bus). Every node tracks its telemetry, status, and parent/children links.

## Reference constants

**Rack (GB200/NVL72-class):** 72 GPUs, 36 CPUs, 132 kW nominal, 115 kW liquid, 17 kW air.
Toggle: *conservative all-rack sizing (132 kW)* vs *liquid-only sizing (115 kW)*.
**Scalable Unit:** 8 racks, 576 GPUs, 288 CPUs, 1.056 MW, one 1.3 MW L2L in-row CDU.
**100 MW:** 95 SUs, 760 racks, 54,720 GPUs, 27,360 CPUs, 100.32 MW, 95 CDUs, 5 halls × 19 SUs.
**200 MW:** 190 SUs, 1,520 racks, 109,440 GPUs, 54,720 CPUs, 200.64 MW, 190 CDUs, 10 halls × 19 SUs.
**Flow:** 1.5 LPM/kW → rack 198 (cons) / 172.5 (liq) LPM; SU 1,584 / 1,380 LPM; 100 MW facility
~150,480 / ~131,100 LPM.
**CDU:** 1.3 MW nominal, secondary supply setpoint 40 °C (≤45 °C), ±1 °C stability 10–100% load,
4 °C L2L approach, HX effectiveness ≥90%, 35 PSID external head, 72 psig secondary limit, 6 bar
PRV, 100 psig primary max, ≤20 PSID primary HX ΔP, PG25 coolant (~1030 kg/m³, ~3.8 kJ/kg·K),
chemistry (pH / conductivity / turbidity), 25 µm filters w/ DP + clog state, leak tray sensor.

All constants live in `/config` (acceptance criterion #14).

## Physics engine (reduced-order, 1 Hz)

- **Workload → power:** `P_rack(t) = P_idle + load_factor(t)·(P_nom − P_idle)`, `P_idle` = 10–15%
  of nominal; split into GPU/CPU liquid heat, residual air heat, aux (net/storage/PSU) heat.
  Seven profiles implemented (dense pretraining, MoE, fine-tuning, RLHF, inference, checkpoint,
  burn-in); scenarios drive a subset.
- **Thermal:** `Q = ṁ·Cp·ΔT` with PG25 properties; per-rack thermal capacitance (transient term);
  `T_junction = T_coolant_in + Q_device·R_θ + transient`. Flags excessive ΔT.
- **Hydraulic:** graph network `ΔP = K·flow²`; pump `head = head_max·speed² − K_pump·flow²`; three
  control modes (constant DP / constant flow / constant pump speed).
- **Heat exchanger (L2L):** `T_sec_supply = T_pri_supply + approach` (4 °C); capacity clamp → if
  `Q > capacity`, degraded mode with rising secondary supply temp; primary valve modulates to
  hold setpoint; primary ΔP + max-flow constraints.
- **Facility heat rejection:** primary pumps + dry cooler/tower with ambient (dry/wet bulb, dew
  point) coupling; plant approach worsens on hot ambient → reduced capacity.
- **Air-side residual:** `Q_air = 17 kW/rack`; containment zones; supply/return air temp, fan
  speed, room temp; hot-aisle plume overlay.
- **Electrical:** downstream load rollup, utilization %, losses, overload/fault/open/degraded
  states; selecting a rack highlights upstream power path + downstream heat path.
- **Controllers:** PID for secondary DP; PID for secondary supply temp via primary valve;
  optional IT-load feedforward to pump speed; pump failover FSM; CDU-group failover FSM; alarm
  manager (threshold, delay, deadband, ack).

## Simulation loop (per tick)

1. Update rack load factors → 2. rack power + heat split → 3. electrical rollup → 4. liquid heat
per rack/SU/CDU → 5. hydraulic flow distribution → 6. pressure drops → 7. local controllers
(DP, flow, temp, primary valve, fan) → 8. HX performance → 9. secondary supply/return temps →
10. rack inlet/outlet temps → 11. junction temp + throttle margin → 12. alarms → 13. BMS state →
14. emit telemetry frame → 15. update overlays + charts. Supports time acceleration and
scenario fast-forward.

## Views (vertical slice)

- **3D facility → hall → SU → rack → GPU/cold-plate** click-drilldown; breadcrumb; orbit/pan/
  zoom; equipment-ID search; upstream/downstream highlight. LOD instancing (blocks at facility
  scale, full detail on selection).
- **Overlay toggles:** Power / Liquid cooling / Air heat / Differential pressure / Flow /
  Temperature / Alarms / Workload allocation / Electrical path / Control zones.
- **Inspector:** click any object → local power, heat, flow, pressure, temp, alarm/controller
  state, connections.
- **Topology graph** — typed graph view of the hierarchy.
- **Telemetry charts** (Recharts) — live 1 Hz ring-buffered series.
- **Alarm/event timeline** — severity, timestamp, equipment id, measured value, threshold,
  recommended action, acknowledgment.
- **Controls view (3 layers):** (1) workload scheduler — allocation, utilization, ramp,
  load-shed; (2) supervisory BMS — setpoints, alarms, event log, CDU group control, energy
  optimization, failover; (3) local controllers — pump VFDs, primary valve, secondary DP/flow/
  temp controllers, filter DP, leak, chemistry, fan. Shows control mode, setpoint vs actual,
  actuator output, error, alarm/failover state, manual/auto, simulated Modbus TCP + optional
  SNMP status.
- **Electrical one-line** and **Cooling P&ID** rendered as schematic overlays inside the
  topology/controls views (not standalone heavy 3D) for this slice, with clickable nodes and
  upstream/downstream highlight.
- **Scenario dashboard:** selector, play/pause/reset, time acceleration, workload heat map,
  telemetry charts, alarm timeline, controller-response chart, before/after summary, pass/fail.

## Scenarios (5 flagship)

Each defines: initial condition, trigger, affected equipment, workload change, physics response,
control action, visual change, telemetry change, alarm behavior, success/failure criteria. The
scenario schema is shared with the deferred 8 so they drop in later.

1. **Dense LLM pretraining ramp-up** — hall 20% idle → launch dense pretraining; rack power ramps
   to 90–95%, secondary return rises, pumps speed up, primary valve opens; hold supply setpoint.
   Success: no rack exceeds thermal margin, supply within tolerance.
2. **MoE spatial imbalance** — expert-routing skew → nonuniform rack heat; hottest-branch flow/
   pressure margin drops; switch to DP control / raise DP setpoint; hottest-vs-average chart +
   branch-flow histogram. Success: shows why average hall load is insufficient.
6. **Pump failover (single CDU)** — SU at 90% → active pump fault → backup starts. Requirements:
   failover ≤5 s; secondary flow ±5%, pressure ±5%, supply temp ±2 °C over the next 30 s. Failed
   pump red, backup green, alarm, flow dip→recover. **Pass/fail indicator.**
10. **Hot day / degraded heat rejection** — facility 80% → ambient rises, tower/dry-cooler
    approach worsens → primary supply warms, secondary approaches 45 °C limit → raise primary
    flow/pump speed/setpoints, shed/shift workload if margin insufficient. Success: demonstrates
    weather → training-throughput coupling.
9. **Leak detection** — leak pan detects coolant → alarm + operator workflow (isolate supply/
   return manually, optional workload migration/derate); no auto shutdown by default. Leak pan
   glows cyan, clickable isolation valves. Success: leak handled as an operational safety
   workflow, not just a thermal issue.

## Acceptance criteria (this version)

Met: #1 (100/200 MW mode toggle updates topology), #2 (100 MW counts), #3 (200 MW counts), #4
(facility→hall→SU→rack→tray/GPU drilldown), #5 (grid→power block→busway→rack shelf), #6 (GPU/
cold-plate→manifold→secondary→CDU→primary→heat rejection), #8 (1 Hz telemetry), #9 (controls
view exposes setpoints/actuals/actuators/alarms/controller state), #10 (pump failover 5 s/30 s
envelope tested numerically), #12 (leak alarm + workflow), #13 (equations, not animations), #14
(constants in config), #15 (README with assumptions/equations/limitations).

Partially met via the 5 flagship set: #7 (scenario launcher runs 5 of 13 now; schema supports
the rest), #11 (CDU-group failover deferred — pump failover covers the failover mechanic).

## Deferred to a later version (explicit)

Scenarios #3, 4, 5, 7, 8, 11, 12, 13; standalone full-3D electrical/P&ID scenes; SQLite/DuckDB
scenario-log persistence (CSV/JSON export is kept); real FastAPI backend (engine is structured
for the swap).

## README (§14)

Purpose, facility scaling assumptions, equations, topology counts, run instructions
(frontend-only), scenario descriptions, control-loop descriptions, known limitations, and how to
extend with a FastAPI backend / CFD / FMUs / OpenUSD / Omniverse. Includes the thesis statement
verbatim.
