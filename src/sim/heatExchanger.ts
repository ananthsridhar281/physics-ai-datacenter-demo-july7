import { EQUIP } from '../config/equipmentDefaults';

export interface CduSecondaryResult {
  secondarySupplyC: number;
  degraded: boolean;
  capacityUsedKw: number;
}

/**
 * L2L (liquid-to-liquid) CDU heat exchanger model.
 * Computes the secondary (rack-side) coolant supply temperature given:
 *   - loadKw: IT heat load the CDU must transfer
 *   - primarySupplyC: facility primary loop supply temperature
 *   - capacityKw: CDU rated capacity
 *
 * Within capacity: secondary supply = primary supply + approach temp.
 * Over capacity: degraded=true; secondary supply rises proportionally to overload.
 */
export function cduSecondarySupply(
  loadKw: number,
  primarySupplyC: number,
  capacityKw: number,
): CduSecondaryResult {
  const degraded = loadKw > capacityKw;
  const overFrac = degraded ? (loadKw - capacityKw) / capacityKw : 0;
  const approach = EQUIP.cdu.approachC + overFrac * 12;
  return {
    secondarySupplyC: primarySupplyC + approach,
    degraded,
    capacityUsedKw: Math.min(loadKw, capacityKw),
  };
}
