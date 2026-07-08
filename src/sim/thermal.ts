import { EQUIP } from '../config/equipmentDefaults';

/** Convert coolant volumetric flow (L/min) to mass flow (kg/s). */
export function lpmToKgPerSec(lpm: number): number {
  // L/min → m^3/s: lpm / 1000 / 60 ; × density (kg/m^3)
  return (lpm / 1000 / 60) * EQUIP.coolant.densityKgM3;
}

/** ΔT (°C) across a coolant stream carrying qKw of heat: Q = m_dot * Cp * ΔT. */
export function deltaTFromHeat(qKw: number, mdotKgS: number): number {
  if (mdotKgS <= 0) return Infinity;
  return qKw / (mdotKgS * EQUIP.coolant.cpKjKgK);
}

/**
 * Silicon junction temperature given coolant inlet temperature (°C), device
 * heat (kW), and an optional transient offset (°C). Rise is set by the
 * device-to-coolant thermal resistance (K/W): a ~1.5 kW GPU from a 40 °C inlet
 * lands at ~70 °C junction.
 */
export function junctionTemp(coolantInC: number, deviceKw: number, transientC = 0): number {
  const riseC = deviceKw * 1000 * EQUIP.thermal.rThetaDeviceToCoolant;
  return coolantInC + riseC + transientC;
}
