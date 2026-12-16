import { describe, it, expect } from 'vitest';
import { buildCard, muted, renderUiTreeToAnsi, span, validateUiTree, visibleWidth } from './ui.js';
import { renderStatuslineTree } from './render.js';
import { VALID_BORDER_STYLES } from './config.js';
import type { CardData, StatuslineState, UiElement } from './types.js';

// eslint-disable-next-line no-control-regex
const stripAnsi = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, '');

const SAMPLE_CARD: CardData = {
  id: 'context',
  priority: 10,
  compact: [span('████', 'green'), muted('▒▒ '), span('50%', 'green', { bold: true }), muted(' · 128K/256K')],
  lines: [
    [span('████████', 'green'), muted('▒▒▒▒▒▒▒▒')],
    [span('50%', 'green', { bold: true }), muted(' · 128K/256K')],
  ],
};

const SAMPLE_STATE: StatuslineState = {
  app: { cli_version: '0.177.4', ui_extensions_version: 1 },
  account: {
    rate_limits: [
      {
        limit_id: 'codex',
        limit_name: null,
        primary_limit: { used_percent: 24, window_minutes: 300, resets_at: Math.floor(Date.now() / 1000) + 7200 },
        secondary_limit: { used_percent: 8, window_minutes: 10080, resets_at: Math.floor(Date.now() / 1000) + 400000 },
      },
    ],
  },
  thread: {
    id: 't1',
    agent: { state: 'ready' },
    model: { id: 'gpt-6.3-astra', display_name: 'GPT-6.3 Astra', reasoning_level: 'xhigh', provider: 'openai' },
    workspace: { cwd: '/tmp' },
    usage: { context: { context_window_size: 256000, used_tokens: 108000, used_percentage: 42 } },
  },
};

describe('ui', () => {
  it('measures ASCII, box-drawing, and wide Unicode characters accurately', () => {
    expect(visibleWidth('╭─ context ─╮')).toBe(13);
    expect(visibleWidth('████▒▒ 50%')).toBe(10);
    expect(visibleWidth('中文')).toBe(4);
  });

  it('produces valid bounded UiTrees within 3 rows for every border style', () => {
    for (const style of VALID_BORDER_STYLES) {
      const tree = renderStatuslineTree(SAMPLE_STATE, { border: style });
      const stats = validateUiTree(tree);
      expect(stats.valid, `border=${style}: ${stats.error}`).toBe(true);
      expect(stats.nodes).toBeLessThanOrEqual(256);
      expect(stats.maxDepth).toBeLessThanOrEqual(16);

      const ansi = renderUiTreeToAnsi(tree, 160, 10);
      const plainLines = stripAnsi(ansi).split('\n');
      expect(plainLines.length).toBeLessThanOrEqual(3);
    }
  });

  it('aligns top, middle, and bottom border widths on full-bordered and open cards', () => {
    for (const style of ['rounded', 'square', 'double', 'thick', 'ascii', 'open'] as const) {
      const card = buildCard(SAMPLE_CARD, style);
      const rendered = stripAnsi(renderUiTreeToAnsi(card, 120, 5)).split('\n');
      expect(rendered).toHaveLength(3);
      expect(visibleWidth(rendered[0]!)).toBe(visibleWidth(rendered[1]!));
      expect(visibleWidth(rendered[1]!)).toBe(visibleWidth(rendered[2]!));
    }
  });

  it('rejects UiTrees that violate Codex node count, depth, or color rules', () => {
    const tooMany: UiElement = {
      type: 'row',
      props: { gap: 1 },
      children: Array.from({ length: 260 }, () => 'x'),
    };
    expect(validateUiTree(tooMany).valid).toBe(false);

    const badColor: UiElement = {
      type: 'text',
      props: { color: '#fff' as `#${string}` },
      children: ['short hex'],
    };
    expect(validateUiTree(badColor).valid).toBe(false);

    let deep: UiElement = 'leaf';
    for (let i = 0; i < 18; i++) {
      deep = { type: 'col', props: { gap: 0 }, children: [deep] };
    }
    expect(validateUiTree(deep).valid).toBe(false);
  });
});
