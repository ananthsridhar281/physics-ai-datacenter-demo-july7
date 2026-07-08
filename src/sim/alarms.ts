import type { Alarm, Severity } from '../types/index';

const HYSTERESIS = 1;

export interface AlarmCandidate {
  id: string;
  type: string;
  severity: Severity;
  equipmentId: string;
  measured: number;
  threshold: number;
  unit: string;
  recommendedAction: string;
}

/**
 * Evaluate a single alarm condition with a hysteresis deadband.
 *
 * - Raises (active=true) when `measured > threshold`.
 * - Once active, stays active until `measured < threshold - HYSTERESIS`, then clears.
 * - Preserves `acknowledged` and `tRaised` from the previous alarm instance.
 *
 * Returns the updated Alarm (may be inactive), or null if never raised.
 */
export function evaluateAlarm(prev: Alarm | null, candidate: AlarmCandidate, t: number): Alarm | null {
  const { measured, threshold } = candidate;
  const wasActive = prev?.active ?? false;

  let active: boolean;
  if (wasActive) {
    // stay active until we drop below (threshold - hysteresis)
    active = measured >= threshold - HYSTERESIS;
  } else {
    active = measured >= threshold;
  }

  if (!active && !prev) {
    // never raised and not raising now
    return null;
  }

  const tRaised = wasActive ? (prev?.tRaised ?? t) : (active ? t : (prev?.tRaised ?? t));
  const message = `${candidate.type} on ${candidate.equipmentId}: ${measured.toFixed(1)}${candidate.unit} (limit ${threshold}${candidate.unit})`;

  return {
    id: candidate.id,
    type: candidate.type,
    severity: candidate.severity,
    equipmentId: candidate.equipmentId,
    message,
    measured,
    threshold,
    unit: candidate.unit,
    recommendedAction: candidate.recommendedAction,
    tRaised,
    acknowledged: prev?.acknowledged ?? false,
    active,
  };
}
