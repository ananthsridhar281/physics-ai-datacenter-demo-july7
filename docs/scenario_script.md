# Scenario Operator Walkthrough

Live demo script for the five flagship scenarios.  For each scenario: what to
click, what to watch in the UI, and the teaching point.

---

## Prep (all scenarios)

1. Open the app.  The facility starts in **100 MW** mode, **conservative** flow
   sizing.  The simulation is stopped.
2. Use the **View** switcher (top-right) to navigate between views.  The default
   is the **3D Facility** view.
3. The **Scenario** bar is at the bottom of the screen.  Use the selector to
   choose a scenario before pressing **Run**.

---

## Scenario 1 — Dense Pre-training Ramp (`dense_ramp`)

**Teaching point:** The cooling system can absorb an ~8.7× step in liquid heat
load in under 30 s, keeping secondary supply within 2 °C of setpoint.

### Steps

1. In the Scenario bar, select **Dense Pre-training Ramp**.
2. Press **Run**.  The scenario starts with all racks at idle; a 30 s warm-up
   runs before the scenario clock starts.
3. Watch the **3D Facility** view: rack heat-map overlays start blue (idle),
   then shift to amber and red as the ramp fires at t = 5 s.
4. Switch to the **Telemetry** view.  Observe:
   - `facilityPowerMw` jumps from ~15 MW to ~100 MW.
   - `secondarySupplyTempC` on CDU-0 spikes briefly then is pulled back to near
     40 °C by the mixing-valve PID.
5. Open **Details** (bottom-right of the Scenario bar) to see live metrics:
   - **Max CDU supply** — should settle ≤ 42 °C.
   - **Min throttle margin** — should remain > 0 °C.
6. At run end (90 s), the verdict panel shows **PASS** when both criteria hold.

### What to call out

- The feedforward pump-speed ramp prevents flow starvation during load step.
- The PID mixing valve damps the thermal transient without overshoot.

---

## Scenario 2 — MoE Spatial Imbalance (`moe_imbalance`)

**Teaching point:** Mixture-of-Experts workloads create heterogeneous per-rack
heat maps; the hottest racks are 1 °C+ hotter than the pod average.

### Steps

1. Select **MoE Spatial Imbalance** and press **Run**.
2. In the **3D Facility** view, enable the **Temperature** overlay (Overlays
   button, top-right).  Observe the patchy, non-uniform pattern as the MoE
   workload fires at t = 5 s — some racks are bright red while neighbours are
   orange or yellow.
3. Contrast with the dense_pretraining pattern (uniform red across the pod).
4. Switch to the **Controls** view.  Under **Rack Status**, the junction
   temperature column shows the spread between hot and cool racks.
5. Open **Details**: the **Junction spread** metric shows how many °C the
   hottest rack is above the average.

### What to call out

- Expert routing is uneven by design; the physical infrastructure must absorb
  this without per-rack flow control in this model.
- This motivates per-rack flow valves and adaptive routing (future work).

---

## Scenario 3 — CDU Pump Failover (`pump_failover`)

**Teaching point:** The pump failover FSM detects a primary pump fault, holds
flow at zero for ~2 s during the `failing_over` transition, then restores flow
via the backup pump — all within the 5 s SLA.

### Steps

1. Select **CDU Pump Failover** and press **Run**.
2. The scenario begins at dense_pretraining; warm-up runs for 30 s.
3. At t = 5 s (scenario clock), a pump fault is injected on CDU-0.
4. Switch to the **Cooling P&ID** view.  Watch CDU-0's pump indicator:
   - Normal state → fault flash → backup pump active (≈ 2 s later).
5. The **Telemetry** view shows:
   - `pumpSpeedPct` for CDU-0: normal → 0 → recovered.
   - `secondaryFlowLpm` dips then recovers.
6. The alarm panel (bell icon or **Alarm Timeline** view) shows a
   `pump_fault` critical alarm raise and subsequent clear.
7. Open **Details**: **Failover time** shows seconds elapsed from fault to
   backup-active; **PASS** if ≤ 5 s.

### What to call out

- The 2 s `failing_over` state models real contactor and valve switching.
- Temperature deviation stays within ±2 °C because the thermal mass of the
  system absorbs the brief flow interruption.

---

## Scenario 4 — Leak Detection Response (`leak_detection`)

**Teaching point:** The leak detector raises a critical alarm within 1 tick
(≤ 2 s) of fault injection, and CDU flow remains stable — triggering an
operator isolation workflow.

### Steps

1. Select **Leak Detection Response** and press **Run**.
2. At t = 5 s, a leak fault is injected on CDU-0.
3. The **Alarm Timeline** view immediately shows a **leak_detected** critical
   alarm for CDU-0.
4. In the Scenario bar, open **Details** → **Verdict** column.  An operator
   prompt appears: "Isolate supply/return valves on CDU-0."
5. Click **Isolate supply/return valves**.  The fault is cleared and the panel
   updates to "CDU isolated — fault cleared."
6. Verify that `secondaryFlowLpm` on CDU-0 never dropped to 0 (flow model
   continues — physical flow loss is out of scope for this demo).

### What to call out

- Alarm hysteresis is 1 unit, so the alarm clears cleanly once the fault is
  resolved and the measured value drops below threshold − 1.
- In production, isolation would trigger automatic CDU bypass and transfer
  the load to a neighbouring CDU via the N+1 spare.

---

## Scenario 5 — Hot Day Ambient Coupling (`hot_day`)

**Teaching point:** Rising outdoor temperature propagates through the primary
water plant (coupling factor 0.6) into CDU secondary supply, demonstrating
that ambient conditions are a first-order operational variable.

### Steps

1. Select **Hot Day — Ambient Thermal Coupling** and press **Run**.
2. The facility starts at 25 °C ambient with dense_pretraining load.
3. Ambient steps every 10 s: **30 °C → 34 °C → 38 °C → 40 °C**.
4. Switch to the **Telemetry** view.  Watch:
   - `waterPlant.primarySupplyC` rises with each step.
   - `secondarySupplyTempC` follows with PID attenuation.
5. Open **Details**: **Primary rise** shows the total increase in primary
   supply temperature; **Max 2° supply** shows the peak secondary supply
   temperature.
6. A `supply_temp_high` warning alarm may appear at 45 °C.
7. Verdict is **PASS** when the primary coupling is demonstrated (rise > 0)
   and the secondary supply increased vs baseline.

### What to call out

- The coupling factor (0.6 °C/°C) reflects a realistic dry-cooler
  approach model.  At 40 °C ambient (15 °C above baseline), the primary
  supply rises 9 °C, which flows into secondary supply.
- This motivates free-cooling hours analysis and adiabatic pre-cooling in
  real data centre design.

---

## Common UI Tips

| Tip | Where |
|---|---|
| Toggle heat/flow/temperature/alarm overlays | Overlays button (top-right, 3D views) |
| Select a rack or CDU to see the Inspector panel | Click on any 3D object |
| Navigate hierarchy (facility → hall → SU → rack → GPU) | Breadcrumb bar |
| Export scenario results | CSV or JSON button in the Scenario bar (after run) |
| Adjust simulation speed | 1× / 2× / 5× / 10× in the Scenario bar |
| Switch facility size | Mode selector (top-left): 100 MW or 200 MW |
