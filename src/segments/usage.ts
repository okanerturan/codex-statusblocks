import type { RateLimitSnapshot, RateLimitWindow, Segment, StatuslineState, StyledLine, StyledSpan } from '../types.js';
import { COLORS, meterSpans, muted, pctColor, span } from '../ui.js';

interface LimitEntry {
  label: string;
  percent: number;
  resetsAt: number;
  scoped?: boolean;
}

const SECS_PER_DAY = 86400;
const SECS_PER_HOUR = 3600;
const SECS_PER_MIN = 60;

export function formatResetCountdown(resetsAtSec: number, nowSec = Date.now() / 1000): string {
  if (!resetsAtSec || !Number.isFinite(resetsAtSec)) return '';
  const diff = Math.floor(resetsAtSec - nowSec);
  if (diff <= 0) return 'now';
  const d = Math.floor(diff / SECS_PER_DAY);
  const h = Math.floor((diff % SECS_PER_DAY) / SECS_PER_HOUR);
  const m = Math.floor((diff % SECS_PER_HOUR) / SECS_PER_MIN);
  if (d > 0) return `${d}d${h > 0 ? `${h}h` : ''}`;
  if (h > 0) return `${h}h${m > 0 ? `${m}m` : ''}`;
  return `${Math.max(1, m)}m`;
}

function windowLabel(win: RateLimitWindow, fallback: string): string {
  const mins = win.window_minutes;
  if (typeof mins !== 'number' || !Number.isFinite(mins) || mins <= 0) return fallback;
  if (mins <= 360) return `${Math.max(1, Math.round(mins / 60))}h`;
  if (mins <= 1500) return '1d';
  const days = Math.max(1, Math.round(mins / 1440));
  return `${days}d`;
}

function toEntry(
  win: RateLimitWindow,
  fallbackLabel: string,
  nowSec: number,
  prefix?: string,
  scoped?: boolean,
): LimitEntry {
  const resetsAt = typeof win.resets_at === 'number' && Number.isFinite(win.resets_at) ? win.resets_at : 0;
  const expired = resetsAt > 0 && resetsAt <= nowSec;
  const rawPct = typeof win.used_percent === 'number' && Number.isFinite(win.used_percent)
    ? win.used_percent
    : 0;
  const percent = expired ? 0 : Math.min(999, Math.max(0, Math.round(rawPct)));
  const base = windowLabel(win, fallbackLabel);
  const label = prefix ? `${prefix} ${base}` : base;
  return { label, percent, resetsAt, scoped };
}

function matchesActiveModel(snap: RateLimitSnapshot, state: StatuslineState): boolean {
  const name = (snap.limit_name || '').toLowerCase().trim();
  const id = (snap.limit_id || '').toLowerCase().trim();
  if (!name && !id) return false;
  const modelName = (state.thread?.model?.display_name || '').toLowerCase();
  const modelId = (state.thread?.model?.id || '').toLowerCase();
  return (
    (!!modelName && (modelName.includes(name) || (!!name && name.includes(modelName)))) ||
    (!!modelId && (modelId.includes(id) || (!!name && modelId.includes(name))))
  );
}

export function extractLimits(state: StatuslineState, nowSec = Date.now() / 1000): LimitEntry[] {
  const snaps = state.account?.rate_limits;
  if (!Array.isArray(snaps) || snaps.length === 0) return [];

  // Primary generic snapshot (codex / unnamed / first snapshot)
  const generic =
    snaps.find(s => !s.limit_name || s.limit_id.toLowerCase() === 'codex') ?? snaps[0];
  const entries: LimitEntry[] = [];

  if (generic?.primary_limit) {
    entries.push(toEntry(generic.primary_limit, '5h', nowSec));
  }
  if (generic?.secondary_limit) {
    entries.push(toEntry(generic.secondary_limit, '7d', nowSec));
  }

  // If there is a distinct model-scoped snapshot matching the active model, include its highest window
  const scopedSnap = snaps.find(s => s !== generic && matchesActiveModel(s, state));
  if (scopedSnap) {
    const prefix = (scopedSnap.limit_name || scopedSnap.limit_id).trim().slice(0, 10);
    const win = scopedSnap.primary_limit ?? scopedSnap.secondary_limit;
    if (win) {
      entries.push(toEntry(win, '7d', nowSec, prefix, true));
    }
  }

  return entries.slice(0, 2);
}

export const usageSegment: Segment = {
  id: 'usage',
  priority: 15,
  enabled(state: StatuslineState): boolean {
    return extractLimits(state).length > 0;
  },
  render(state: StatuslineState) {
    const nowSec = Date.now() / 1000;
    const entries = extractLimits(state, nowSec);
    if (entries.length === 0) {
      return { id: 'usage', priority: 15, compact: [muted('–')], lines: [[muted('–')]] };
    }

    // Compact 1-line layout (3-row full bordered card)
    const compact: StyledSpan[] = [];
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]!;
      const rst = formatResetCountdown(e.resetsAt, nowSec);
      if (i === 0) {
        compact.push(...meterSpans(e.percent, 4), muted(' '));
      } else {
        compact.push(muted(' · '));
      }
      compact.push(span(`${e.percent}%`, pctColor(e.percent), { bold: true }));
      if (rst) compact.push(muted(` ↻${rst}`));
      compact.push(muted(' '));
      compact.push(e.scoped ? span(e.label, COLORS.brand, { bold: true }) : muted(e.label));
    }

    // 2-line aligned layout (open / surface / none cards)
    const formatted = entries.map(e => ({
      entry: e,
      pctText: `${e.percent}%`,
      rstText: formatResetCountdown(e.resetsAt, nowSec),
    }));
    const pctW = Math.max(...formatted.map(f => f.pctText.length), 3);
    const rstW = Math.max(...formatted.map(f => (f.rstText ? f.rstText.length + 2 : 0)));
    const labelW = Math.max(...formatted.map(f => f.entry.label.length));

    const lines: StyledLine[] = formatted.map(({ entry, pctText, rstText }) => {
      const row: StyledSpan[] = [
        ...meterSpans(entry.percent, 6),
        muted(' · '),
        span(pctText.padStart(pctW, ' '), pctColor(entry.percent), { bold: true }),
      ];
      if (rstW > 0) {
        const rstBlock = rstText ? `↻ ${rstText}`.padEnd(rstW, ' ') : ' '.repeat(rstW);
        row.push(muted(` · ${rstBlock}`));
      }
      const paddedLabel = entry.label.padEnd(labelW, ' ');
      row.push(muted(' · '));
      row.push(entry.scoped ? span(paddedLabel, COLORS.brand, { bold: true }) : muted(paddedLabel));
      return row;
    });

    return {
      id: 'usage',
      priority: 15,
      compact,
      lines,
    };
  },
};
