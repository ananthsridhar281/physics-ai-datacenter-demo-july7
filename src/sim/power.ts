import { EQUIP } from '../config/equipmentDefaults';
export interface PowerSplit { totalKw: number; liquidKw: number; airKw: number; auxKw: number; }
export function rackPower(loadFactor: number, nominalKw: number, idleKw: number): PowerSplit {
  const totalKw = idleKw + loadFactor * (nominalKw - idleKw);
  const frac = totalKw / nominalKw;
  // Residual air heat: partly fixed (fans/PSU always on), partly load-scaling,
  // capped at the rack's nominal air budget and never exceeding total power.
  const airKw = Math.min(EQUIP.rack.airPowerKw * (0.5 + 0.5 * frac), totalKw);
  // Auxiliary conversion/network/storage heat, ~3% of load.
  const auxKw = Math.min(0.03 * totalKw, Math.max(0, totalKw - airKw));
  // Remainder is liquid-cooled compute heat. By construction the three terms
  // sum to totalKw at every load factor (energy conservation).
  const liquidKw = Math.max(0, totalKw - airKw - auxKw);
  return { totalKw, liquidKw, airKw, auxKw };
}
