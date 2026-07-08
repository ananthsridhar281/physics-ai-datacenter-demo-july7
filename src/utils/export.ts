/**
 * Scenario log export — CSV and JSON download helpers.
 *
 * `exportScenarioLog(result, format)` serialises a scenario result to a
 * browser-downloadable file.  In non-browser environments (e.g. Vitest / Node)
 * the function returns the serialised string instead of triggering a download.
 */

export interface ScenarioLogResult {
  scenarioId?: string;
  verdict: 'pass' | 'fail';
  metrics: Record<string, number>;
  timeline: { tSec: number; label: string }[];
  // Optional: captured per-frame telemetry series.
  series?: Array<{
    t: number;
    facilityPowerMw: number;
    facilityHeatMw: number;
    activeRacks: number;
    [key: string]: unknown;
  }>;
}

// ── Formatters ────────────────────────────────────────────────────────────────

function toJson(result: ScenarioLogResult): string {
  // Emit the full structure; series included when present.
  return JSON.stringify(result, null, 2);
}

function toCsv(result: ScenarioLogResult): string {
  const sections: string[] = [];

  // Section 1 — metadata / verdict.
  sections.push([
    '# SCENARIO LOG',
    `scenarioId,${result.scenarioId ?? ''}`,
    `verdict,${result.verdict}`,
  ].join('\n'));

  // Section 2 — metrics.
  const metricLines = ['# METRICS', 'key,value'];
  for (const [k, v] of Object.entries(result.metrics)) {
    metricLines.push(`${csvCell(k)},${csvCell(typeof v === 'number' ? v.toFixed(4) : String(v))}`);
  }
  sections.push(metricLines.join('\n'));

  // Section 3 — timeline events.
  const timelineLines = ['# TIMELINE', 'tSec,label'];
  for (const e of result.timeline) {
    timelineLines.push(`${e.tSec},${csvCell(e.label)}`);
  }
  sections.push(timelineLines.join('\n'));

  // Section 4 — per-frame series (optional).
  if (result.series && result.series.length > 0) {
    const seriesLines = ['# TELEMETRY SERIES', 't,facilityPowerMw,facilityHeatMw,activeRacks'];
    for (const f of result.series) {
      seriesLines.push(
        [
          f.t.toFixed(1),
          (f.facilityPowerMw ?? 0).toFixed(4),
          (f.facilityHeatMw ?? 0).toFixed(4),
          String(f.activeRacks ?? 0),
        ].join(','),
      );
    }
    sections.push(seriesLines.join('\n'));
  }

  // Separate sections with a blank line each.
  return sections.join('\n\n');
}

/** Escape a single CSV cell value. */
function csvCell(v: string): string {
  // Wrap in quotes if the value contains a comma, quote, or newline.
  if (/[",\n]/.test(v)) {
    return `"${v.replace(/"/g, '""')}"`;
  }
  return v;
}

// ── Download helper ───────────────────────────────────────────────────────────

function download(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Serialise and download a scenario log.
 *
 * @param result - The scenario result (verdict + metrics + timeline; optional series).
 * @param format - 'csv' or 'json'.
 * @returns The serialised string (always). In a browser environment the file is
 *          also triggered as a download via a temporary anchor element.
 */
export function exportScenarioLog(
  result: ScenarioLogResult,
  format: 'csv' | 'json',
): string {
  const scenarioId = result.scenarioId ?? 'scenario';
  const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

  if (format === 'json') {
    const content = toJson(result);
    if (typeof document !== 'undefined') {
      download(content, `${scenarioId}_${ts}.json`, 'application/json');
    }
    return content;
  } else {
    const content = toCsv(result);
    if (typeof document !== 'undefined') {
      download(content, `${scenarioId}_${ts}.csv`, 'text/csv');
    }
    return content;
  }
}
