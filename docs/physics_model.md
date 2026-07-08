# Physics Model Reference

This document describes every physical equation used in the simulation engine,
with the constant values, units, and the source file in which they live.

All tunable constants are defined in `src/config/equipmentDefaults.ts` as the
`EQUIP` object unless otherwise noted.

---

## 1. Workload → Power  (`src/sim/workloads.ts`, `src/sim/power.ts`)

### Load factor

Each rack is assigned a deterministic, time-varying load factor `lf ∈ [0, 1]`
based on its assigned `WorkloadProfile` and a per-rack seed (integer from 0
upward, assigned at topology-build time).

| Profile | Nominal lf range | Notes |
|---|---|---|
| `dense_pretraining` | 0.85 – 0.98 | Periodic checkpoint dip to ~0.4 for 10 s every 300 s |
| `moe` | 0.55 – 0.98 | Spatially skewed by per-rack seed |
| `fine_tuning` | 0 or 0.6 – 0.9 | ~40 % of racks active |
| `rlhf` | 0.15 – 0.98 | Bursty sawtooth, period 120 s |
| `inference` | 0.10 – 0.95 | Prefill spikes over decode plateau |
| `checkpoint` | 0.30 – 0.40 | Steady low load |
| `burn_in` | 1.00 | Constant full load |
| `idle` | 0.02 | Near-zero incremental draw |

### Rack power split

```
P_total = P_idle + lf × (P_nom − P_idle)

P_air   = min(P_air_nom × (0.5 + 0.5 × (P_total / P_nom)),  P_total)
P_aux   = min(0.03 × P_total,  max(0,  P_total − P_air))
P_liq   = max(0,  P_total − P_air − P_aux)
```

Constants:

| Symbol | Value | Location |
|---|---|---|
| `P_nom` | 132 kW | `EQUIP.rack.nominalPowerKw` |
| `P_idle` | `P_nom × idleFraction` = 0.12 × 132 = **15.84 kW** | `EQUIP.rack.idleFraction` |
| `P_air_nom` | 17 kW | `EQUIP.rack.airPowerKw` |

The three power terms always sum to `P_total` (energy conservation).

---

## 2. Thermal: coolant temperature rise  (`src/sim/thermal.ts`)

### Volumetric → mass flow conversion

```
ṁ  [kg/s]  =  (flow [L/min] / 1000 / 60) × ρ
```

| Symbol | Value | Location |
|---|---|---|
| `ρ` (PG25 density) | 1030 kg/m³ | `EQUIP.coolant.densityKgM3` |

### Temperature rise (Q = ṁ · Cp · ΔT)

```
ΔT  =  Q_liq [kW] / (ṁ [kg/s] × Cp [kJ/(kg·K)])
```

| Symbol | Value | Location |
|---|---|---|
| `Cp` (PG25 specific heat) | 3.8 kJ/(kg·K) | `EQUIP.coolant.cpKjKgK` |

Used to compute both per-rack coolant outlet temperature and per-CDU return
temperature.

### GPU junction temperature

```
T_j  =  T_coolant_in  +  (Q_gpu [kW] × 1000) × R_θ  +  T_transient
```

where `Q_gpu = P_liq / gpuCount` (equal distribution across 72 GPUs per rack).

| Symbol | Value | Location |
|---|---|---|
| `R_θ` (device-to-coolant) | 0.02 K/W | `EQUIP.thermal.rThetaDeviceToCoolant` |

### Throttle margin

```
throttleMarginC  =  T_throttle_limit − T_j
```

| Symbol | Value | Location |
|---|---|---|
| `T_throttle_limit` | 90 °C | `EQUIP.thermal.throttleLimitC` |

A positive margin means the GPU is below the throttle threshold. A margin ≤ 0
indicates a thermal throttle condition.

---

## 3. Hydraulics  (`src/sim/hydraulics.ts`)

### Branch pressure drop

```
ΔP_branch  =  K_branch × flow²
```

| Symbol | Value | Location |
|---|---|---|
| `K_branch` (per rack) | 0.0025 (LPM²-psid units) | `EQUIP.hydraulics.rackBranchK` |

### Pump head–flow curve

```
H_pump  =  H_max × speed²  −  K_q × flow²
```

| Symbol | Value | Location |
|---|---|---|
| `H_max` | 45 psid | `EQUIP.hydraulics.pumpHeadMaxPsid` |
| `K_q` | 0.00015 | `EQUIP.hydraulics.pumpKq` |

### Parallel-branch equal-DP solve

All racks in a Scalable Unit share a common differential pressure `DP`.  Given
individual branch resistances `K_i` and a total SU flow `Q_total`:

```
sqrt(DP) × Σ_i (1 / sqrt(K_i))  =  Q_total
→  DP  =  (Q_total / Σ_i (1/sqrt(K_i)))²
→  flow_i  =  sqrt(DP / K_i)
```

The result is converted to psid: `DP_psid = DP_raw × 0.145`.

---

## 4. Heat Exchanger (L2L CDU)  (`src/sim/heatExchanger.ts`)

```
T_sec_supply  =  T_pri_supply  +  T_approach
```

Within rated capacity (`loadKw ≤ capacityKw`):

```
T_approach  =  approachC  =  4 °C
```

When the CDU is overloaded (`loadKw > capacityKw`):

```
overFrac  =  (loadKw − capacityKw) / capacityKw
T_approach  =  approachC  +  overFrac × 12
degraded  =  true
```

| Symbol | Value | Location |
|---|---|---|
| `approachC` | 4 °C | `EQUIP.cdu.approachC` |
| `capacityKw` | 1 300 kW per CDU | `EQUIP.cdu.capacityKw` |

---

## 5. Ambient → Primary Supply Coupling  (`src/sim/engine.ts`)

The primary water-plant supply temperature rises linearly with outdoor
dry-bulb temperature above the baseline:

```
T_pri_supply  =  T_pri_baseline  +  max(0,  T_ambient − T_ambient_baseline) × 0.6
```

| Symbol | Value | Location |
|---|---|---|
| `T_pri_baseline` | 32 °C | `EQUIP.waterPlant.primarySupplyC` |
| `T_ambient_baseline` | 25 °C | `EQUIP.ambient.dryBulbC` |
| coupling factor | 0.6 °C/°C | hard-coded in `engine.ts` |

---

## 6. Electrical Rollup  (`src/sim/engine.ts` → `rollupElectrical`)

Power shelves are seeded from their fed rack powers.  The tree is then walked
bottom-up, applying a **2 % distribution loss per level**:

```
P_parent  =  Σ P_children × 1.02
losses    =  Σ P_children × 0.02
```

Utilisation is calculated against each node's breaker rating:

```
capacityKw  =  (breakerRatingA × voltageV × sqrt(3)) / 1000
utilizationPct  =  min(100,  P_node / capacityKw × 100)
```

---

## 7. PID Controller with Anti-Windup  (`src/sim/controls.ts`)

```
e(t)  =  setpoint − measured
u(t)  =  Kp × e  +  Ki × ∫e dt  +  Kd × (Δe / Δt)
```

Anti-windup: when `u` saturates at `u_min` or `u_max`, the integrator
contribution that caused saturation is backed out:

```
if u > u_max:  u = u_max;  integral -= e × dt
if u < u_min:  u = u_min;  integral -= e × dt
```

Per-CDU PID parameters (set in `engine.ts`):

| Controller | Kp | Ki | Kd | Output range |
|---|---|---|---|---|
| Temperature (mixing valve) | 0.6 | 0.25 | 0 | 0 – 15 °C offset |
| DP (pump speed) | 2.0 | 0.5 | 0 | 30 – 100 % |
| Flow (pump speed) | 0.05 | 0.02 | 0 | 30 – 100 % |

### Feedforward (pump speed from IT load)

```
speed_ff  =  20  +  80 × min(1,  Q_it / Q_nom)
```

This maps zero IT load → 20 % speed and full IT load → 100 % speed.

---

## 8. Pump Failover FSM  (`src/sim/controls.ts`)

Three-state FSM per CDU:

```
active  →[fault]→  failing_over  →[tSinceFault ≥ 2 s]→  backup_active
```

During `failing_over`, `pumpSpeedPct = 0`.  `backup_active` restores normal
speed; `tSinceFault` accumulates for telemetry and alarm observability.

A symmetric CDU-group failover FSM (`cduGroupFailoverStep`) operates at the
BMS supervisory level with the same 2 s transition time.

---

## 9. BMS Supervisory Load-Shed  (`src/sim/bms.ts`)

Load-shed is engaged when more than 20 % of CDUs are in `degraded` state:

```
degradedFrac  =  degradedCount / totalCduCount
loadShedActive  =  degradedFrac > 0.20
shedFraction  =  min(0.5,  degradedFrac)   (when shedding)
```

When shedding, any rack running a heavy workload profile (anything except
`idle` or `checkpoint`) is downgraded to `checkpoint`.

---

## 10. Alarm Thresholds and Hysteresis  (`src/sim/alarms.ts`)

Alarms use a **hysteresis deadband of 1 unit** (same units as the measured
value):

```
raise:  measured ≥ threshold
clear:  measured <  threshold − 1
```

Key thresholds (all from `EQUIP` or engine constants):

| Alarm type | Threshold | Severity |
|---|---|---|
| `supply_temp_high` | 45 °C secondary supply | warning |
| `return_temp_high` | 65 °C secondary return | warning |
| `filter_dp_high` | 15 psid filter ΔP | warning |
| `hx_capacity_exceeded` | 1 299 kW capacity used | critical |
| `junction_margin_low` | margin error ≥ 5 °C | warning |
| `leak_detected` | fault flag set | critical |
| `pump_fault` | fault flag set | critical |

---

## 11. Facility Topology Counts

Derived from `src/config/facility100mw.ts` and `src/config/facility200mw.ts`,
expanded by the topology generator (`src/topology/generator.ts`, seed 42):

| Configuration | Halls | SUs/hall | Total SUs | Racks | GPUs | CDUs | IT Power |
|---|---|---|---|---|---|---|---|
| 100 MW | 5 | 19 | 95 | 760 | 54 720 | 95 | 100.32 MW |
| 200 MW | 10 | 19 | 190 | 1 520 | 109 440 | 190 | 200.64 MW |

Flow constants:

| Symbol | Value | Location |
|---|---|---|
| `lpmPerKw` | 1.5 L/min per kW | `EQUIP.flow.lpmPerKw` |
| conservative SU flow | 1 584 L/min | `EQUIP.su.conservativeFlowLpm` |
| liquid-only SU flow | 1 380 L/min | `EQUIP.su.liquidOnlyFlowLpm` |
| secondary setpoint | 40 °C | `EQUIP.cdu.supplySetpointC` |
| secondary limit | 45 °C | `EQUIP.cdu.maxSetpointC` |
| secondary pressure limit | 72 psig | `EQUIP.cdu.secondaryLimitPsig` |
