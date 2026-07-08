import { useStore } from '../state/store';
import type { OverlayKey } from '../state/store';

type GroupDef = {
  label: string;
  keys: { key: OverlayKey; label: string }[];
};

const GROUPS: GroupDef[] = [
  {
    label: 'Thermal',
    keys: [
      { key: 'temperature', label: 'Temp' },
      { key: 'air', label: 'Air' },
      { key: 'liquid', label: 'Liquid' },
    ],
  },
  {
    label: 'Power',
    keys: [
      { key: 'power', label: 'Power' },
      { key: 'electrical', label: 'Electrical' },
    ],
  },
  {
    label: 'Flow',
    keys: [
      { key: 'flow', label: 'Flow' },
      { key: 'dp', label: 'DP' },
    ],
  },
  {
    label: 'Ops',
    keys: [
      { key: 'alarms', label: 'Alarms' },
      { key: 'workload', label: 'Workload' },
      { key: 'controlZones', label: 'Ctrl Zones' },
    ],
  },
];

export function OverlayToggles() {
  const overlays = useStore((s) => s.overlays);
  const toggleOverlay = useStore((s) => s.toggleOverlay);

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2">
      {GROUPS.map((group) => (
        <div key={group.label} className="flex items-center gap-1">
          <span className="mr-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            {group.label}
          </span>
          {group.keys.map(({ key, label }) => {
            const active = overlays[key];
            return (
              <button
                key={key}
                onClick={() => toggleOverlay(key)}
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-brand text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
