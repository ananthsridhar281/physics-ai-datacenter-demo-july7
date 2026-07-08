import { EQUIP } from '../config/equipmentDefaults';

/** Branch pressure drop: ΔP = K * flow^2 (K in raw units, flow in LPM). */
export function branchDp(k: number, flow: number): number {
  return k * flow * flow;
}

/** Pump head (psid) as function of relative speed (0..1) and flow (LPM). */
export function pumpHead(speed: number, flow: number): number {
  return EQUIP.hydraulics.pumpHeadMaxPsid * speed * speed - EQUIP.hydraulics.pumpKq * flow * flow;
}

export interface SuFlowSolution { rackFlows: number[]; dpPsid: number; }

/**
 * Solve parallel branch flows for a scalable unit. All branches share a common
 * differential pressure DP; each branch flow is sqrt(DP / K_i). We pick DP so
 * the flows sum to `totalFlowLpm` (invSqrtK method):
 *   sum flow_i = sqrt(DP) * Σ 1/sqrt(K_i) = total
 *   => DP = (total / Σ 1/sqrt(K_i))^2
 */
export function solveSuFlow(branchKs: number[], totalFlowLpm: number): SuFlowSolution {
  const invSqrtK = branchKs.map((k) => 1 / Math.sqrt(k));
  const sumInv = invSqrtK.reduce((a, b) => a + b, 0);
  const sqrtDp = sumInv > 0 ? totalFlowLpm / sumInv : 0;
  const dp = sqrtDp * sqrtDp;
  const rackFlows = branchKs.map((k) => Math.sqrt(dp / k));
  const dpPsid = dp * 0.145;
  return { rackFlows, dpPsid };
}
