import type { Segment, StatuslineState, StyledSpan, UiColor } from '../types.js';
import { COLORS, muted, span } from '../ui.js';

function stateMeta(raw?: string): { label: string; color: UiColor } {
  switch ((raw || 'ready').toLowerCase()) {
    case 'working':
      return { label: '● WORKING', color: COLORS.cyan };
    case 'thinking':
      return { label: '● THINKING', color: COLORS.yellow };
    case 'waiting':
      return { label: '● WAITING', color: COLORS.magenta };
    case 'starting':
      return { label: '● STARTING', color: COLORS.muted };
    case 'ready':
    default:
      return { label: '● READY', color: COLORS.green };
  }
}

function permissionSummary(state: StatuslineState): string {
  const perms = state.thread?.permissions;
  const approval = state.thread?.approval?.policy;
  if (perms?.display_name) return perms.display_name.toLowerCase();
  if (perms?.type === 'disabled') return 'full access';
  if (perms?.file_system?.type === 'unrestricted') return 'unrestricted';
  if (perms?.file_system?.type === 'restricted') return 'sandbox';
  if (approval === 'never') return 'auto';
  if (approval) return approval;
  return 'codex';
}

export const stateSegment: Segment = {
  id: 'state',
  priority: 30,
  enabled: () => true,
  render(state: StatuslineState) {
    const meta = stateMeta(state.thread?.agent?.state);
    const pill: StyledSpan = span(meta.label, meta.color, { bold: true });
    const sub = permissionSummary(state);

    return {
      id: 'state',
      priority: 30,
      compact: [pill],
      lines: [[pill], [muted(sub)]],
    };
  },
};
