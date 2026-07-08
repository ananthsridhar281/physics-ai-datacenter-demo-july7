import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from './store';
describe('store', () => {
  beforeEach(() => { useStore.getState().init('100MW'); });
  it('initializes 100MW topology and can switch to 200MW', () => {
    expect(Object.keys(useStore.getState().topology!.racks).length).toBe(760);
    useStore.getState().setMode('200MW');
    expect(Object.keys(useStore.getState().topology!.racks).length).toBe(1520);
  });
  it('selection + breadcrumb drilldown', () => {
    const hallId = useStore.getState().topology!.facility.hallIds[0];
    useStore.getState().select('hall', hallId);
    expect(useStore.getState().selection).toEqual({ kind: 'hall', id: hallId });
  });
  it('overlay toggle', () => {
    const before = useStore.getState().overlays.temperature;
    useStore.getState().toggleOverlay('temperature');
    expect(useStore.getState().overlays.temperature).toBe(!before);
  });
  it('tick advances frame without starting a timer', () => {
    useStore.getState().init('100MW');
    useStore.getState().tickOnce(1);
    expect(useStore.getState().frame).not.toBeNull();
    expect(useStore.getState().frame!.t).toBeGreaterThan(0);
  });
});
