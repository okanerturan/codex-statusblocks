import type { BorderStyle, Segment, StatusBlocksConfig, StatuslineState, UiElement, UiTree } from './types.js';
import { buildCard, validateUiTree } from './ui.js';
import { contextSegment } from './segments/context.js';
import { modelSegment } from './segments/model.js';
import { usageSegment } from './segments/usage.js';
import { stateSegment } from './segments/state.js';
import { gitSegment } from './segments/git.js';

export const DEFAULT_SEGMENTS = ['context', 'model', 'usage', 'state', 'git'];

const SEGMENT_MAP: Record<string, Segment> = {
  context: contextSegment,
  model: modelSegment,
  usage: usageSegment,
  state: stateSegment,
  git: gitSegment,
};

export function renderStatuslineTree(
  state: StatuslineState,
  config: StatusBlocksConfig = {},
): UiTree {
  const order = config.segments && config.segments.length > 0 ? config.segments : DEFAULT_SEGMENTS;
  const style: BorderStyle = config.border ?? 'rounded';

  const active = order
    .map(id => SEGMENT_MAP[id])
    .filter((seg): seg is Segment => seg !== undefined && seg.enabled(state));

  if (active.length === 0) return null;

  const cards = active.map(seg => ({
    priority: seg.priority,
    element: buildCard(seg.render(state), style),
  }));

  const makeRoot = (items: UiElement[]): UiTree => ({
    type: 'row',
    props: { gap: 1, rowGap: 0, wrap: 'wrap' },
    children: items,
  });

  // Always enforce Codex's 256-node / 64 KiB UiTree contract by dropping lowest-priority cards if ever exceeded.
  let remaining = cards;
  let tree = makeRoot(remaining.map(c => c.element));
  while (remaining.length > 1 && !validateUiTree(tree).valid) {
    let dropIdx = 0;
    for (let i = 1; i < remaining.length; i++) {
      if (remaining[i]!.priority > remaining[dropIdx]!.priority) dropIdx = i;
    }
    remaining = remaining.filter((_, i) => i !== dropIdx);
    tree = makeRoot(remaining.map(c => c.element));
  }

  return validateUiTree(tree).valid ? tree : null;
}
