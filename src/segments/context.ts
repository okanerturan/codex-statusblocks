import type { ContextInfo, Segment, StatuslineState } from '../types.js';
import { barSpans, lineWidth, muted, pctColor, span } from '../ui.js';

export function formatTokens(n: number): string {
  const safe = Math.max(0, Math.round(n || 0));
  if (safe >= 999500) return `${(safe / 1000000).toFixed(1)}M`;
  if (safe >= 1000) return `${Math.round(safe / 1000)}K`;
  return String(safe);
}

function matchesRawTotal(tokens: number, rawTotal: number, rawPct: number): boolean {
  if (tokens <= 0 || rawTotal <= 0) return false;
  const expectedPct = (tokens / rawTotal) * 100;
  const diff = Math.abs(expectedPct - rawPct);
  const tol = Number.isInteger(rawPct)
    ? Math.max(0.6, Math.min(1, rawPct * 0.06))
    : Math.min(1, Math.max(0.1, rawPct * 0.03));
  return diff <= tol;
}

export function resolveContextUsage(
  ctx?: ContextInfo,
): { pct: number; used: number; total: number } {
  const rawTotal =
    typeof ctx?.context_window_size === 'number' && ctx.context_window_size > 0
      ? ctx.context_window_size
      : 0;
  const rawPct =
    typeof ctx?.used_percentage === 'number' && Number.isFinite(ctx.used_percentage)
      ? ctx.used_percentage
      : null;
  const usedTokens =
    typeof ctx?.used_tokens === 'number' && Number.isFinite(ctx.used_tokens)
      ? Math.max(0, ctx.used_tokens)
      : 0;

  if (rawTotal <= 0) {
    const pct = rawPct != null ? Math.min(100, Math.max(0, Math.round(rawPct))) : 0;
    return { pct, used: usedTokens, total: 0 };
  }

  if (rawPct == null) {
    const used = Math.min(usedTokens, rawTotal);
    const pct = Math.min(100, Math.max(0, Math.round((usedTokens / rawTotal) * 100)));
    return { pct, used, total: rawTotal };
  }

  if (rawPct <= 0) {
    if (rawPct < 0) return { pct: 0, used: 0, total: rawTotal };
    const used = usedTokens > 0 && (usedTokens / rawTotal) * 100 < 1 ? usedTokens : 0;
    return { pct: 0, used, total: rawTotal };
  }

  const pct = Math.min(100, Math.max(0, Math.round(rawPct)));
  const clampedRawPct = Math.min(100, Math.max(0, rawPct));

  if (usedTokens > 0) {
    if (matchesRawTotal(usedTokens, rawTotal, rawPct)) {
      return { pct, used: Math.min(usedTokens, rawTotal), total: rawTotal };
    }
    const implied = Math.round(usedTokens / (rawPct / 100));
    if (implied > 0 && implied <= rawTotal * 1.02) {
      const ceiling = implied >= rawTotal * 0.985 ? rawTotal : Math.max(1, implied);
      return { pct, used: Math.min(usedTokens, ceiling), total: ceiling };
    }
  }

  const used = Math.min(Math.round((clampedRawPct / 100) * rawTotal), rawTotal);
  return { pct, used, total: rawTotal };
}

export const contextSegment: Segment = {
  id: 'context',
  priority: 10,
  enabled(state: StatuslineState): boolean {
    const ctx = state.thread?.usage?.context;
    return !!(
      ctx &&
      ((ctx.context_window_size && ctx.context_window_size > 0) ||
        ctx.used_percentage != null ||
        ctx.used_tokens != null)
    );
  },
  render(state: StatuslineState) {
    const { pct, used, total } = resolveContextUsage(state.thread?.usage?.context);
    const pctCol = pctColor(pct);
    const ratio = total > 0 ? `${formatTokens(used)}/${formatTokens(total)}` : formatTokens(used);

    const compact = [
      ...barSpans(pct, 6),
      muted(' '),
      span(`${pct}%`, pctCol, { bold: true }),
      muted(` · ${ratio}`),
    ];

    const line2 = [
      span(`${pct}%`, pctCol, { bold: true }),
      muted(` · ${ratio}`),
    ];
    const barWidth = Math.max(14, lineWidth(line2));
    const line1 = barSpans(pct, barWidth);

    return {
      id: 'context',
      priority: 10,
      compact,
      lines: [line1, line2],
    };
  },
};
