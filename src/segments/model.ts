import { basename } from 'path';
import { homedir } from 'os';
import type { Segment, StatuslineState, StyledSpan, UiColor } from '../types.js';
import { COLORS, muted, span } from '../ui.js';

function tildeDir(dir: string): string {
  const home = homedir();
  if (dir === home) return '~';
  if (dir.startsWith(home + '/') || dir.startsWith(home + '\\')) {
    return '~' + dir.slice(home.length);
  }
  return dir;
}

function shortDir(dir: string, maxLen = 22): string {
  const tilde = tildeDir(dir);
  return tilde.length <= maxLen ? tilde : basename(dir) || tilde;
}

function effortStyle(level: string): { color?: UiColor; bold?: boolean } {
  switch (level.toLowerCase()) {
    case 'high':
      return { color: COLORS.yellow };
    case 'xhigh':
      return { color: COLORS.orange };
    case 'ultra':
    case 'max':
      return { color: COLORS.orange, bold: true };
    default:
      return {};
  }
}

function formatModelName(raw: string): string {
  // Clean trailing "(xhigh)" etc. and title-case gpt- models nicely if raw id is passed
  const cleaned = raw
    .replace(/\s*\((?:low|medium|high|xhigh|ultra|max)\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^gpt-/i.test(cleaned)) {
    return cleaned.replace(/^gpt-/i, 'GPT-');
  }
  return cleaned || 'Codex';
}

export const modelSegment: Segment = {
  id: 'model',
  priority: 20,
  enabled: () => true,
  render(state: StatuslineState) {
    const model = state.thread?.model;
    const rawName = model?.display_name || model?.id || 'Codex';
    const name = formatModelName(rawName);

    let effort = model?.reasoning_level?.trim().toLowerCase() || '';
    if (!effort) {
      const m = rawName.match(/\((low|medium|high|xhigh|ultra|max)\)/i);
      if (m?.[1]) effort = m[1].toLowerCase();
    }

    const cwd = state.thread?.workspace?.cwd;
    const dir = cwd ? shortDir(cwd) : '';

    const tier = model?.service_tier_display_name || (
      model?.service_tier && model.service_tier !== 'default' ? model.service_tier : ''
    );

    const usd = state.thread?.usage?.cost?.total_cost_usd;
    const costStr = typeof usd === 'number' && Number.isFinite(usd) && usd > 0
      ? `$${usd >= 1 ? usd.toFixed(2) : usd.toFixed(3)}`
      : '';

    const rawVersion = state.app?.cli_version?.replace(/^v/i, '').trim() || '';
    const versionStr = rawVersion ? `v${rawVersion}` : '';

    const nameSpan = span(name, COLORS.brand, { bold: true });
    const effortSpan = effort
      ? (() => {
          const st = effortStyle(effort);
          return span(effort, st.color, { bold: st.bold });
        })()
      : null;

    // Compact 1-line layout (for 3-row bordered cards)
    const compact: StyledSpan[] = [nameSpan];
    if (effortSpan) compact.push(muted(' · '), effortSpan);
    if (dir) compact.push(muted(` · ${dir}`));
    else if (versionStr) compact.push(muted(` · ${versionStr}`));

    // 2-line layout (for open / surface / none cards)
    const line1: StyledSpan[] = [nameSpan];
    if (dir) line1.push(muted(` · ${dir}`));

    const line2Parts: StyledSpan[] = [];
    if (effortSpan) line2Parts.push(effortSpan);
    if (tier) line2Parts.push(muted(tier));
    if (costStr) line2Parts.push(muted(costStr));
    if (versionStr) line2Parts.push(muted(versionStr));

    const line2: StyledSpan[] = [];
    for (let i = 0; i < line2Parts.length; i++) {
      if (i > 0) line2.push(muted(' · '));
      line2.push(line2Parts[i]!);
    }

    return {
      id: 'model',
      priority: 20,
      compact,
      lines: [line1, line2.length > 0 ? line2 : [muted(model?.provider || 'codex')]],
    };
  },
};
