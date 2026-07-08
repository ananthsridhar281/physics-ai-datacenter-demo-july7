import { describe, it, expect } from 'vitest';
import { buildTopology } from './generator';
describe('topology generator', () => {
  it('100 MW: 5 halls, 95 SUs, 760 racks, 54720 GPUs, 95 CDUs', () => { const t = buildTopology('100MW', 'conservative'); expect(t.facility.hallIds.length).toBe(5); expect(Object.keys(t.sus).length).toBe(95); expect(Object.keys(t.racks).length).toBe(760); expect(Object.keys(t.gpus).length).toBe(54720); expect(Object.keys(t.cdus).length).toBe(95); });
  it('200 MW: 10 halls, 190 SUs, 1520 racks, 109440 GPUs, 190 CDUs', () => { const t = buildTopology('200MW', 'conservative'); expect(t.facility.hallIds.length).toBe(10); expect(Object.keys(t.racks).length).toBe(1520); expect(Object.keys(t.gpus).length).toBe(109440); expect(Object.keys(t.cdus).length).toBe(190); });
  it('every rack links to a valid SU and CDU; every SU has 8 racks', () => { const t = buildTopology('100MW', 'conservative'); for (const su of Object.values(t.sus)) { expect(su.rackIds.length).toBe(8); expect(t.cdus[su.cduId]).toBeDefined(); su.rackIds.forEach(rid => expect(t.racks[rid].suId).toBe(su.id)); } });
  it('electrical tree roots at utility and reaches rack power shelves', () => { const t = buildTopology('100MW', 'conservative'); const root = t.electrical[t.rootElectricalId]; expect(root.kind).toBe('utility'); const shelves = Object.values(t.electrical).filter(n => n.kind === 'power_shelf'); expect(shelves.length).toBe(760); });
  it('is deterministic', () => { const a = buildTopology('100MW', 'conservative'); const b = buildTopology('100MW', 'conservative'); expect(Object.keys(a.racks)).toEqual(Object.keys(b.racks)); expect(a.racks[Object.keys(a.racks)[0]].branchK).toBe(b.racks[Object.keys(b.racks)[0]].branchK); });
});
