import { useState } from 'react';
import { useStore } from '../state/store';
import type { Severity, NodeKind } from '../types/index';

// ── Severity chip ──────────────────────────────────────────────────────────

function SeverityChip({ severity }: { severity: Severity }) {
  const styles: Record<Severity, string> = {
    info: 'bg-slate-100 text-slate-500',
    warning: 'bg-warn/10 text-warn',
    critical: 'bg-fault/10 text-fault',
  };
  return (
    <span className={`shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${styles[severity]}`}>
      {severity}
    </span>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────

function severityRank(s: Severity): number {
  return s === 'critical' ? 0 : s === 'warning' ? 1 : 2;
}

function guessKind(equipmentId: string): NodeKind {
  if (equipmentId.startsWith('rack-')) return 'rack';
  if (equipmentId.startsWith('cdu-')) return 'cdu';
  if (equipmentId.startsWith('su-')) return 'su';
  if (equipmentId.startsWith('hall-')) return 'hall';
  if (equipmentId.startsWith('elec-')) return 'utility';
  return 'rack';
}

function formatTime(t: number): string {
  const d = new Date(t);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

// ── Main component ─────────────────────────────────────────────────────────

export function AlarmTimeline() {
  const frame = useStore((s) => s.frame);
  const ackAlarm = useStore((s) => s.ackAlarm);
  const select = useStore((s) => s.select);
  const [severityFilter, setSeverityFilter] = useState<'all' | 'warning' | 'critical'>('all');

  const allAlarms = frame?.alarms ?? [];

  const filtered = allAlarms
    .filter((a) => a.active)
    .filter((a) => {
      if (severityFilter === 'all') return true;
      return a.severity === severityFilter;
    })
    .sort((a, b) => {
      const sd = severityRank(a.severity) - severityRank(b.severity);
      if (sd !== 0) return sd;
      return b.tRaised - a.tRaised;
    });

  const totalActive = allAlarms.filter((a) => a.active && !a.acknowledged).length;

  return (
    <div className="flex h-full flex-col">
      {/* Filter bar */}
      <div className="flex items-center gap-1 border-b border-slate-100 px-2 py-1.5">
        {(['all', 'warning', 'critical'] as const).map((f) => (
          <button
            key={f}
            onClick={() => setSeverityFilter(f)}
            className={`rounded px-2 py-0.5 text-[10px] font-semibold transition-colors ${
              severityFilter === f
                ? f === 'critical'
                  ? 'bg-fault text-white'
                  : f === 'warning'
                  ? 'bg-warn text-white'
                  : 'bg-slate-200 text-slate-700'
                : 'text-slate-400 hover:text-slate-600'
            }`}
          >
            {f}
          </button>
        ))}
        {totalActive > 0 && (
          <span className="ml-auto text-[10px] font-bold text-fault">{totalActive} active</span>
        )}
      </div>

      {/* Alarm list */}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="flex h-full items-center justify-center text-[11px] text-slate-400">
            {allAlarms.filter((a) => a.active).length === 0 ? 'No active alarms' : 'No alarms match filter'}
          </div>
        ) : (
          <ul>
            {filtered.map((alarm) => (
              <li
                key={alarm.id}
                className={`border-b border-slate-50 px-2 py-2 ${alarm.acknowledged ? 'opacity-40' : ''}`}
              >
                <div className="flex items-start gap-1.5">
                  <SeverityChip severity={alarm.severity} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-1">
                      <span className="truncate text-[10px] font-semibold text-slate-800">
                        {alarm.type}
                      </span>
                    </div>
                    <button
                      onClick={() => select(guessKind(alarm.equipmentId), alarm.equipmentId)}
                      className="truncate text-[10px] text-brand hover:underline block"
                    >
                      {alarm.equipmentId}
                    </button>
                    <div className="text-[9px] text-slate-500">
                      {alarm.measured.toFixed(1)} {alarm.unit} (thr: {alarm.threshold.toFixed(1)})
                    </div>
                    <div className="mt-0.5 text-[9px] text-slate-400 leading-tight">
                      {alarm.recommendedAction}
                    </div>
                    <div className="mt-0.5 flex items-center justify-between">
                      <span className="text-[9px] text-slate-300">{formatTime(alarm.tRaised)}</span>
                      {!alarm.acknowledged && (
                        <button
                          onClick={() => ackAlarm(alarm.id)}
                          className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-semibold text-slate-500 hover:bg-slate-200 hover:text-slate-700"
                        >
                          Ack
                        </button>
                      )}
                      {alarm.acknowledged && (
                        <span className="text-[9px] text-slate-300">Ack'd</span>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
