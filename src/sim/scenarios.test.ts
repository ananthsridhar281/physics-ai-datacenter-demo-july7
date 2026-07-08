import { describe, it, expect } from 'vitest';
import { buildTopology } from '../topology/generator';
import { createEngine } from '../sim/engine';
import { SCENARIOS } from '../config/scenarios';
import { runScenario } from './scenarios';
describe('scenarios', () => {
  it('exposes 5 flagship scenarios with the full schema', () => {
    expect(SCENARIOS.length).toBe(5);
    for (const s of SCENARIOS) {
      expect(s).toHaveProperty('id'); expect(s).toHaveProperty('trigger');
      expect(s).toHaveProperty('successCriteria'); expect(typeof s.evaluate).toBe('function');
    }
  });
  it('pump failover: backup active <=5 s, produces a verdict, timeline mentions backup', () => {
    const eng = createEngine(buildTopology('100MW','conservative'));
    const scn = SCENARIOS.find(s => s.id === 'pump_failover')!;
    const result = runScenario(eng, scn, { fastForward: true });
    expect(result.metrics.failoverSeconds).toBeLessThanOrEqual(5);
    expect(['pass','fail']).toContain(result.verdict);
    expect(result.timeline.some(e => /backup/i.test(e.label))).toBe(true);
  });
});
