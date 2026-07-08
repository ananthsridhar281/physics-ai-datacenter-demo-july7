import { describe, it, expect } from 'vitest';
import { branchDp, pumpHead, solveSuFlow } from './hydraulics';
describe('hydraulics', () => {
  it('ΔP = K*flow^2', () => {
    expect(branchDp(0.0025, 100)).toBeCloseTo(0.0025 * 100 * 100, 6);
  });
  it('pump head drops with flow, rises with speed^2', () => {
    expect(pumpHead(1.0, 100)).toBeGreaterThan(pumpHead(1.0, 300));
    expect(pumpHead(1.0, 100)).toBeGreaterThan(pumpHead(0.5, 100));
  });
  it('solveSuFlow returns per-rack flows summing near total demand', () => {
    const branchKs = Array(8).fill(0.0025);
    const { rackFlows, dpPsid } = solveSuFlow(branchKs, 1584);
    const sum = rackFlows.reduce((a,b)=>a+b,0);
    expect(sum).toBeCloseTo(1584, 0);
    expect(dpPsid).toBeGreaterThan(0);
  });
  it('higher-K (more resistive) branch gets less flow', () => {
    const { rackFlows } = solveSuFlow([0.005,0.0025,0.0025,0.0025,0.0025,0.0025,0.0025,0.0025], 1584);
    expect(rackFlows[0]).toBeLessThan(rackFlows[1]);
  });
});
