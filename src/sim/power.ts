import { EQUIP } from '../config/equipmentDefaults';
export interface PowerSplit { totalKw: number; liquidKw: number; airKw: number; auxKw: number; }
export function rackPower(loadFactor: number, nominalKw: number, idleKw: number): PowerSplit {
  const totalKw = idleKw + loadFactor * (nominalKw - idleKw);
  const frac = totalKw / nominalKw;
  const airKw = EQUIP.rack.airPowerKw * (0.5 + 0.5 * frac);
  const liquidKw = (EQUIP.rack.liquidPowerKw / nominalKw) * totalKw;
  const auxKw = Math.max(0, totalKw - liquidKw - airKw);
  return { totalKw, liquidKw, airKw, auxKw };
}
