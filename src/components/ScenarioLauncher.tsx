/**
 * ScenarioLauncher — bottom-bar scenario runner UI.
 *
 * Scenario selector, Play/Pause/Reset, time-acceleration, narrative panel,
 * before/after metrics, pass/fail verdict, and scenario-specific operator prompts.
 */

import { useState } from 'react';
import { Play, Pause, RotateCcw, CheckCircle, XCircle, ChevronDown, Download } from 'lucide-react';
import { useStore } from '../state/store';
import type { LiveScenarioResult } from '../state/store';
import { SCENARIOS } from '../config/scenarios';
import { exportScenarioLog } from '../utils/export';

// ── Time-scale options ────────────────────────────────────────────────────────
const TIME_SCALES = [1, 2, 5, 10] as const;

// ── Helpers ───────────────────────────────────────────────────────────────────

function MetricRow({ label, value, unit, highlight }: { label: string; value: string | number; unit?: string; highlight?: 'ok' | 'warn' | 'fault' }) {
  const textClass = highlight === 'ok' ? 'text-ok' : highlight === 'warn' ? 'text-warn' : highlight === 'fault' ? 'text-fault' : 'text-slate-800';
  return (
    <div className="flex items-baseline justify-between gap-2 text-[10px]">
      <span className="text-slate-500">{label}</span>
      <span className={`font-semibold ${textClass}`}>
        {value}
        {unit && <span className="ml-0.5 text-slate-400">{unit}</span>}
      </span>
    </div>
  );
}

// ── Scenario-specific metric formatting ───────────────────────────────────────

function renderMetrics(scenarioId: string, result: LiveScenarioResult) {
  const { metrics } = result;
  switch (scenarioId) {
    case 'pump_failover': {
      const fs = metrics.failoverSeconds ?? 0;
      return (
        <>
          <MetricRow
            label="Failover time"
            value={`${fs.toFixed(1)} s`}
            highlight={fs <= 5 ? 'ok' : 'fault'}
          />
          <div className="text-[9px] text-slate-400">Target: ≤ 5 s</div>
          {metrics.maxTempDeviation !== undefined && (
            <MetricRow
              label="Max temp deviation"
              value={metrics.maxTempDeviation.toFixed(2)}
              unit="°C"
              highlight={metrics.maxTempDeviation <= 2 ? 'ok' : 'fault'}
            />
          )}
        </>
      );
    }
    case 'dense_ramp': {
      return (
        <>
          <MetricRow
            label="Max CDU supply"
            value={(metrics.maxSupply ?? 0).toFixed(2)}
            unit="°C"
            highlight={(metrics.maxSupply ?? 0) <= 42 ? 'ok' : 'fault'}
          />
          <MetricRow
            label="Min throttle margin"
            value={(metrics.minMargin ?? 0).toFixed(2)}
            unit="°C"
            highlight={(metrics.minMargin ?? 0) > 0 ? 'ok' : 'fault'}
          />
        </>
      );
    }
    case 'moe_imbalance': {
      return (
        <>
          <MetricRow
            label="Junction spread"
            value={(metrics.spread ?? 0).toFixed(2)}
            unit="°C"
            highlight={(metrics.spread ?? 0) > 1 ? 'ok' : 'warn'}
          />
          <MetricRow
            label="Min throttle margin"
            value={(metrics.minMargin ?? 0).toFixed(2)}
            unit="°C"
            highlight={(metrics.minMargin ?? 0) > 0 ? 'ok' : 'fault'}
          />
        </>
      );
    }
    case 'leak_detection': {
      const ds = metrics.detectSeconds ?? 0;
      return (
        <>
          <MetricRow
            label="Detect time"
            value={ds === Infinity ? '> run' : `${ds.toFixed(0)} s`}
            highlight={ds <= 2 ? 'ok' : 'fault'}
          />
          <div className="text-[9px] text-slate-400">Target: ≤ 2 s</div>
          <MetricRow
            label="Min flow post-fault"
            value={(metrics.minFlow ?? 0).toFixed(1)}
            unit="L/min"
            highlight={(metrics.minFlow ?? 0) > 0 ? 'ok' : 'fault'}
          />
        </>
      );
    }
    case 'hot_day': {
      return (
        <>
          <MetricRow
            label="Primary rise"
            value={(metrics.primaryRise ?? 0).toFixed(2)}
            unit="°C"
            highlight={(metrics.primaryRise ?? 0) > 0 ? 'ok' : 'fault'}
          />
          <MetricRow
            label="Max 2° supply"
            value={(metrics.maxSecondarySupply ?? 0).toFixed(2)}
            unit="°C"
          />
        </>
      );
    }
    default: {
      return (
        <>
          {Object.entries(metrics).slice(0, 4).map(([k, v]) => (
            <MetricRow key={k} label={k} value={typeof v === 'number' ? v.toFixed(3) : String(v)} />
          ))}
        </>
      );
    }
  }
}

// ── Leak-isolation operator prompt ────────────────────────────────────────────

function LeakIsolationPrompt({ cduId }: { cduId: string }) {
  const engine = useStore((s) => s.engine);
  const [done, setDone] = useState(false);

  if (done) {
    return (
      <div className="mt-1 rounded-md bg-ok/10 px-2 py-1 text-[10px] font-semibold text-ok">
        CDU isolated — fault cleared
      </div>
    );
  }

  return (
    <div className="mt-1 rounded-md border border-fault/40 bg-fault/5 px-2 py-1.5">
      <div className="mb-1 text-[10px] font-bold text-fault">Operator action required</div>
      <div className="mb-2 text-[10px] text-slate-600">
        Isolate supply/return valves on {cduId} to prevent coolant loss.
      </div>
      <button
        onClick={() => {
          if (engine) engine.clearFault('leak', cduId);
          setDone(true);
        }}
        className="rounded bg-fault px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-fault/80 transition-colors"
      >
        Isolate supply/return valves
      </button>
    </div>
  );
}

// ── Main ScenarioLauncher ─────────────────────────────────────────────────────

export function ScenarioLauncher() {
  const simStatus = useStore((s) => s.simStatus);
  const timeScale = useStore((s) => s.timeScale);
  const activeScenarioId = useStore((s) => s.activeScenarioId);
  const scenarioResult = useStore((s) => s.scenarioResult) as LiveScenarioResult | null;
  const scenarioElapsed = useStore((s) => s.scenarioElapsed);
  const topology = useStore((s) => s.topology);

  const play = useStore((s) => s.play);
  const pause = useStore((s) => s.pause);
  const reset = useStore((s) => s.reset);
  const setTimeScale = useStore((s) => s.setTimeScale);
  const startScenario = useStore((s) => s.startScenario);
  const stopScenario = useStore((s) => s.stopScenario);

  const [selectedId, setSelectedId] = useState<string>(SCENARIOS[0].id);
  const [narrativeOpen, setNarrativeOpen] = useState(false);

  const selectedScenario = SCENARIOS.find((s) => s.id === selectedId) ?? SCENARIOS[0];
  const isRunning = simStatus === 'running';
  const hasActiveScenario = activeScenarioId !== null;

  // CDU id for leak scenario operator prompt
  const firstCduId = topology ? Object.keys(topology.cdus)[0] : '';

  function handlePlay() {
    if (hasActiveScenario) {
      // Scenario already running — just unpause the tick loop
      play();
    } else {
      // Start fresh scenario run
      startScenario(selectedId);
    }
  }

  function handleReset() {
    stopScenario();
    reset();
  }

  const durationSec = selectedScenario.durationSec ?? 90;
  const progressPct = hasActiveScenario ? Math.min(100, (scenarioElapsed / durationSec) * 100) : 0;

  return (
    <div className="border-t border-slate-200 bg-white">
      {/* ── Main launcher bar ─────────────────────────────────────────────── */}
      <div className="flex h-12 items-center gap-3 px-4">
        {/* Label */}
        <span className="shrink-0 text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Scenario
        </span>

        {/* Scenario selector */}
        <div className="flex items-center gap-1">
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            disabled={hasActiveScenario}
            className="rounded border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 focus:border-brand focus:outline-none disabled:opacity-50"
          >
            {SCENARIOS.map((s) => (
              <option key={s.id} value={s.id}>{s.title}</option>
            ))}
          </select>
        </div>

        {/* Play / Pause / Reset */}
        <div className="flex items-center gap-1">
          <button
            onClick={isRunning ? pause : handlePlay}
            title={isRunning ? 'Pause' : hasActiveScenario ? 'Resume' : 'Start scenario'}
            className="flex items-center gap-1 rounded bg-brand px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-brand/80 transition-colors"
          >
            {isRunning ? <Pause size={11} /> : <Play size={11} />}
            {isRunning ? 'Pause' : hasActiveScenario ? 'Resume' : 'Run'}
          </button>
          <button
            onClick={handleReset}
            title="Reset"
            className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition-colors"
          >
            <RotateCcw size={13} />
          </button>
        </div>

        {/* Time-scale selector */}
        <div className="flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5">
          {TIME_SCALES.map((ts) => (
            <button
              key={ts}
              onClick={() => setTimeScale(ts)}
              className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold transition-colors ${
                timeScale === ts ? 'bg-white text-brand shadow-sm' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              {ts}×
            </button>
          ))}
        </div>

        {/* Progress bar (only when scenario active) */}
        {hasActiveScenario && (
          <div className="flex flex-1 items-center gap-2 min-w-0">
            <div className="flex-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-brand transition-all duration-500"
                style={{ width: `${progressPct.toFixed(1)}%` }}
              />
            </div>
            <span className="shrink-0 text-[10px] text-slate-400">
              {scenarioElapsed}s / {durationSec}s
            </span>
          </div>
        )}

        {/* Verdict badge (once result available) */}
        {scenarioResult && (
          <div className="flex shrink-0 items-center gap-1.5">
            {scenarioResult.verdict === 'pass' ? (
              <CheckCircle size={16} className="text-ok" />
            ) : (
              <XCircle size={16} className="text-fault" />
            )}
            <span className={`text-[10px] font-bold ${scenarioResult.verdict === 'pass' ? 'text-ok' : 'text-fault'}`}>
              {scenarioResult.verdict.toUpperCase()}
            </span>
          </div>
        )}

        {/* Export buttons (only when a result is available) */}
        {scenarioResult && (
          <div className="flex items-center gap-1">
            <button
              onClick={() => exportScenarioLog(scenarioResult, 'csv')}
              title="Export CSV"
              className="flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
            >
              <Download size={10} />
              CSV
            </button>
            <button
              onClick={() => exportScenarioLog(scenarioResult, 'json')}
              title="Export JSON"
              className="flex items-center gap-0.5 rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-50 hover:text-slate-700 transition-colors"
            >
              <Download size={10} />
              JSON
            </button>
          </div>
        )}

        {/* Narrative toggle */}
        <button
          onClick={() => setNarrativeOpen((o) => !o)}
          className="ml-auto flex items-center gap-0.5 text-[10px] text-slate-400 hover:text-slate-600 transition-colors"
        >
          Details
          <ChevronDown size={11} className={`transition-transform ${narrativeOpen ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* ── Expanded details drawer ──────────────────────────────────────── */}
      {narrativeOpen && (
        <div className="border-t border-slate-100 bg-slate-50 px-4 py-3">
          <div className="grid grid-cols-3 gap-4 text-xs">
            {/* Col 1: Scenario narrative */}
            <div>
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {selectedScenario.title}
              </div>
              <div className="space-y-1 text-[10px] text-slate-600">
                <div>
                  <span className="font-semibold text-slate-700">Trigger: </span>
                  {selectedScenario.trigger}
                </div>
                <div>
                  <span className="font-semibold text-slate-700">Physics: </span>
                  {selectedScenario.physicsResponse}
                </div>
                <div>
                  <span className="font-semibold text-slate-700">Criteria: </span>
                  {selectedScenario.successCriteria}
                </div>
              </div>
            </div>

            {/* Col 2: Before/after metrics */}
            <div>
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Results
              </div>
              {scenarioResult && scenarioResult.scenarioId === selectedId ? (
                <div className="space-y-1">
                  {renderMetrics(selectedId, scenarioResult)}
                </div>
              ) : hasActiveScenario ? (
                <div className="text-[10px] text-slate-400 italic">Running… ({scenarioElapsed}s elapsed)</div>
              ) : (
                <div className="text-[10px] text-slate-400 italic">Run a scenario to see results</div>
              )}
            </div>

            {/* Col 3: Verdict + scenario-specific operator prompts */}
            <div>
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Verdict
              </div>
              {scenarioResult && scenarioResult.scenarioId === selectedId ? (
                <div>
                  <div className={`flex items-center gap-1.5 text-sm font-bold ${scenarioResult.verdict === 'pass' ? 'text-ok' : 'text-fault'}`}>
                    {scenarioResult.verdict === 'pass'
                      ? <CheckCircle size={16} />
                      : <XCircle size={16} />}
                    {scenarioResult.verdict === 'pass' ? 'PASS' : 'FAIL'}
                  </div>

                  {/* Pump failover: show failover seconds prominently */}
                  {selectedId === 'pump_failover' && scenarioResult.metrics.failoverSeconds !== undefined && (
                    <div className="mt-2 rounded-md bg-slate-100 px-2 py-1.5">
                      <div className="text-[10px] text-slate-500">Failover completed in</div>
                      <div className={`text-base font-bold ${scenarioResult.metrics.failoverSeconds <= 5 ? 'text-ok' : 'text-fault'}`}>
                        {scenarioResult.metrics.failoverSeconds.toFixed(1)} s
                      </div>
                      <div className="text-[9px] text-slate-400">Target: ≤ 5 s</div>
                    </div>
                  )}

                  {/* Leak detection: operator workflow prompt */}
                  {selectedId === 'leak_detection' && firstCduId && (
                    <LeakIsolationPrompt cduId={firstCduId} />
                  )}

                  {/* Timeline (last 4 events) */}
                  {scenarioResult.timeline.length > 0 && (
                    <div className="mt-2">
                      <div className="mb-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-400">Timeline</div>
                      <div className="space-y-0.5">
                        {scenarioResult.timeline.slice(-4).map((e, i) => (
                          <div key={i} className="flex items-baseline gap-1 text-[10px]">
                            <span className="shrink-0 font-mono text-brand">{e.tSec}s</span>
                            <span className="text-slate-600">{e.label}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-[10px] text-slate-400 italic">
                  {hasActiveScenario ? 'Evaluating…' : '—'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
