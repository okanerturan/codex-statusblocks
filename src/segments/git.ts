import { execFileSync } from 'child_process';
import type { Segment, StatuslineState, StyledSpan } from '../types.js';
import { COLORS, muted, span } from '../ui.js';

const GIT_CACHE_TTL_MS = 4000;
const GIT_TOTAL_BUDGET_MS = 1200;
const MAX_CACHE_ENTRIES = 32;

export interface GitInfo {
  branch: string;
  staged: number;
  modified: number;
  added: number;
  removed: number;
}

const gitCache = new Map<string, { ts: number; info: GitInfo | null }>();

export function clearGitCache(): void {
  gitCache.clear();
}

function defang(s: string): string {
  return s.replace(/[^\x20-\x7e\u00a0-\uffff]/g, '');
}

function runGit(cwd: string, args: string[], deadlineMs: number): string {
  const remaining = deadlineMs - Date.now();
  if (remaining <= 50) throw new Error('git budget exceeded');
  return execFileSync('git', ['--no-optional-locks', ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'ignore'],
    timeout: Math.min(remaining, 600),
    windowsHide: true,
  }).trim();
}

export function getGitInfo(cwd: string): GitInfo | null {
  const now = Date.now();
  const cached = gitCache.get(cwd);
  if (cached && now - cached.ts <= GIT_CACHE_TTL_MS) {
    return cached.info;
  }

  let info: GitInfo | null = null;
  const deadline = now + GIT_TOTAL_BUDGET_MS;
  try {
    let branch = runGit(cwd, ['branch', '--show-current'], deadline);
    if (!branch) {
      const sha = runGit(cwd, ['rev-parse', '--short', 'HEAD'], deadline);
      if (sha) branch = `@${sha}`;
    }
    if (branch) {
      let stagedOut = '';
      let modifiedOut = '';
      try {
        stagedOut = runGit(cwd, ['diff', '--cached', '--numstat'], deadline);
        modifiedOut = runGit(cwd, ['diff', '--numstat'], deadline);
      } catch {
        // Branch is still valid even if diff exceeded the budget
      }
      const stagedLines = stagedOut ? stagedOut.split('\n').filter(Boolean) : [];
      const modifiedLines = modifiedOut ? modifiedOut.split('\n').filter(Boolean) : [];
      let added = 0;
      let removed = 0;
      for (const line of [...stagedLines, ...modifiedLines]) {
        const [a, r] = line.split('\t');
        if (a && a !== '-') added += parseInt(a, 10) || 0;
        if (r && r !== '-') removed += parseInt(r, 10) || 0;
      }
      info = {
        branch: defang(branch),
        staged: stagedLines.length,
        modified: modifiedLines.length,
        added,
        removed,
      };
    }
  } catch {
    info = null;
  }

  if (gitCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = gitCache.keys().next().value;
    if (oldestKey !== undefined) gitCache.delete(oldestKey);
  }
  gitCache.set(cwd, { ts: Date.now(), info });
  return info;
}

export const gitSegment: Segment = {
  id: 'git',
  priority: 40,
  enabled(state: StatuslineState): boolean {
    const cwd = state.thread?.workspace?.cwd;
    if (!cwd) return false;
    const info = getGitInfo(cwd);
    return info !== null && info.branch !== '';
  },
  render(state: StatuslineState) {
    const cwd = state.thread?.workspace?.cwd || '';
    const info = cwd ? getGitInfo(cwd) : null;
    if (!info) {
      return { id: 'git', priority: 40, compact: [muted('–')], lines: [[muted('–')]] };
    }

    const branchText = info.branch.length > 24 ? `${info.branch.slice(0, 23)}…` : info.branch;
    const branchSpan = span(branchText, COLORS.cyan);

    // Compact 1-line layout (3-row full bordered card)
    const compact: StyledSpan[] = [branchSpan];
    const compactParts: StyledSpan[] = [];
    if (info.staged > 0) compactParts.push(span(`${info.staged}s`, COLORS.green));
    if (info.modified > 0) compactParts.push(span(`${info.modified}m`, COLORS.yellow));
    if (info.added > 0 || info.removed > 0) {
      if (info.added > 0) compactParts.push(span(`+${info.added}`, COLORS.green));
      if (info.removed > 0) compactParts.push(span(`-${info.removed}`, COLORS.red));
    }
    if (compactParts.length === 0) {
      compact.push(muted(' · clean'));
    } else {
      compact.push(muted(' · '));
      for (let i = 0; i < compactParts.length; i++) {
        if (i > 0) compact.push(muted(' '));
        compact.push(compactParts[i]!);
      }
    }

    // 2-line layout (open / surface / none cards)
    const line2: StyledSpan[] = [];
    if (info.staged > 0) line2.push(span(`${info.staged} staged`, COLORS.green));
    if (info.modified > 0) {
      if (line2.length > 0) line2.push(muted(' · '));
      line2.push(span(`${info.modified} modified`, COLORS.yellow));
    }
    if (line2.length === 0) line2.push(muted('clean'));
    if (info.added > 0 || info.removed > 0) {
      line2.push(muted(' · '));
      line2.push(span(`+${info.added}`, COLORS.green));
      line2.push(muted(' '));
      line2.push(span(`-${info.removed}`, COLORS.red));
    }

    return {
      id: 'git',
      priority: 40,
      compact,
      lines: [[branchSpan], line2],
    };
  },
};
