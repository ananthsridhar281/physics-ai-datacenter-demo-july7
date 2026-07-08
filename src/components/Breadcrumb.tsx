import { ChevronRight, Home } from 'lucide-react';
import { useStore } from '../state/store';

export function Breadcrumb() {
  const breadcrumbPath = useStore((s) => s.breadcrumbPath);
  const select = useStore((s) => s.select);
  const drillUp = useStore((s) => s.drillUp);
  const mode = useStore((s) => s.mode);

  function handleHome() {
    // Navigate up to facility level by calling drillUp until empty
    // Simplest: clear selection by drilling all the way up
    const path = breadcrumbPath;
    for (let i = 0; i < path.length; i++) drillUp();
  }

  return (
    <nav className="flex items-center gap-1 px-3 py-1.5 text-sm font-medium text-slate-500">
      {/* Mode badge */}
      <span className="mr-2 rounded bg-brand px-1.5 py-0.5 text-[11px] font-bold text-white">
        {mode}
      </span>

      {/* Facility/Home crumb */}
      <button
        onClick={handleHome}
        className="flex items-center gap-1 rounded px-1 py-0.5 text-slate-600 hover:bg-slate-100 hover:text-brand"
      >
        <Home size={13} />
        <span>Facility</span>
      </button>

      {/* Dynamic path segments */}
      {breadcrumbPath.map((item, idx) => (
        <span key={item.id} className="flex items-center gap-1">
          <ChevronRight size={13} className="text-slate-400" />
          {idx < breadcrumbPath.length - 1 ? (
            <button
              onClick={() => select(item.kind, item.id)}
              className="rounded px-1 py-0.5 capitalize hover:bg-slate-100 hover:text-brand"
            >
              {item.id}
            </button>
          ) : (
            <span className="rounded px-1 py-0.5 font-semibold capitalize text-slate-800">
              {item.id}
            </span>
          )}
        </span>
      ))}
    </nav>
  );
}
