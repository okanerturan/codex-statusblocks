import { describe, it, expect, beforeEach } from 'vitest';
import { execFileSync } from 'child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { contextSegment, formatTokens, resolveContextUsage } from './context.js';
import { modelSegment } from './model.js';
import { usageSegment, formatResetCountdown } from './usage.js';
import { stateSegment } from './state.js';
import { clearGitCache, gitSegment } from './git.js';
import type { StatuslineState, StyledLine } from '../types.js';

const lineText = (line: StyledLine) => line.map(s => s.text).join('');

describe('contextSegment', () => {
  it('formats 999.5K+ as 1.0M instead of 1000K', () => {
    expect(formatTokens(999499)).toBe('999K');
    expect(formatTokens(999500)).toBe('1.0M');
    expect(formatTokens(1048576)).toBe('1.0M');
  });

  it('aligns denominator with auto-compact ceiling and clamps over-100% usage', () => {
    expect(
      resolveContextUsage({
        context_window_size: 1000000,
        used_tokens: 256000,
        used_percentage: 50,
      }),
    ).toEqual({ pct: 50, used: 256000, total: 512000 });

    expect(
      resolveContextUsage({
        context_window_size: 1000000,
        used_tokens: 520000,
        used_percentage: 102,
      }),
    ).toEqual({ pct: 100, used: 509804, total: 509804 });

    expect(
      resolveContextUsage({
        context_window_size: 256000,
        used_percentage: 115,
      }),
    ).toEqual({ pct: 100, used: 256000, total: 256000 });

    expect(
      resolveContextUsage({
        context_window_size: 256000,
        used_percentage: -10,
      }),
    ).toEqual({ pct: 0, used: 0, total: 256000 });
  });

  it('renders compact and 2-line layouts cleanly', () => {
    const state: StatuslineState = {
      thread: {
        usage: { context: { context_window_size: 256000, used_tokens: 108000, used_percentage: 42.2 } },
      },
    };
    expect(contextSegment.enabled(state)).toBe(true);
    const card = contextSegment.render(state);
    expect(lineText(card.compact)).toContain('42% · 108K/256K');
    expect(lineText(card.lines[1]!)).toBe('42% · 108K/256K');
  });
});

describe('modelSegment', () => {
  it('formats model name, effort, directory, cost, and CLI version', () => {
    const state: StatuslineState = {
      app: { cli_version: '0.177.4' },
      thread: {
        model: {
          id: 'gpt-6.3-astra',
          display_name: 'gpt-6.3-astra',
          reasoning_level: 'xhigh',
          service_tier_display_name: 'priority',
          provider: 'openai',
        },
        workspace: { cwd: '/tmp/my-app' },
        usage: { cost: { total_cost_usd: 1.25 } },
      },
    };
    const card = modelSegment.render(state);
    expect(lineText(card.compact)).toBe('GPT-6.3-astra · xhigh · /tmp/my-app');
    expect(lineText(card.lines[0]!)).toBe('GPT-6.3-astra · /tmp/my-app');
    expect(lineText(card.lines[1]!)).toBe('xhigh · priority · $1.25 · v0.177.4');
  });
});

describe('usageSegment', () => {
  it('formats 5h and 7d rate limits with countdowns and zeroes expired windows', () => {
    const now = Math.floor(Date.now() / 1000);
    const state: StatuslineState = {
      account: {
        rate_limits: [
          {
            limit_id: 'codex',
            limit_name: null,
            primary_limit: { used_percent: 45, window_minutes: 300, resets_at: now - 60 },
            secondary_limit: { used_percent: 18, window_minutes: 10080, resets_at: now + 3 * 86400 + 4 * 3600 },
          },
        ],
      },
    };
    expect(usageSegment.enabled(state)).toBe(true);
    const card = usageSegment.render(state);
    expect(lineText(card.compact)).toContain('0%');
    expect(lineText(card.compact)).toContain('5h');
    expect(lineText(card.compact)).toContain('18%');
    expect(lineText(card.compact)).toContain('7d');
    expect(formatResetCountdown(now - 10, now)).toBe('now');
    expect(formatResetCountdown(now + 2 * 3600 + 15 * 60, now)).toBe('2h15m');
  });

  it('disables itself when no rate limits are reported', () => {
    expect(usageSegment.enabled({})).toBe(false);
    expect(usageSegment.enabled({ account: { rate_limits: [] } })).toBe(false);
  });
});

describe('stateSegment', () => {
  it('renders each Codex RunState with permission summary', () => {
    for (const [raw, expected] of [
      ['ready', '● READY'],
      ['working', '● WORKING'],
      ['thinking', '● THINKING'],
      ['waiting', '● WAITING'],
      ['starting', '● STARTING'],
    ] as const) {
      const card = stateSegment.render({
        thread: { agent: { state: raw }, permissions: { type: 'disabled', display_name: 'Full Access' } },
      });
      expect(lineText(card.compact)).toBe(expected);
      expect(lineText(card.lines[1]!)).toBe('full access');
    }
  });
});

describe('gitSegment', () => {
  beforeEach(() => clearGitCache());

  it('reads branch, staged, modified, and diff stats in a git repository', () => {
    const dir = mkdtempSync(join(tmpdir(), 'codex-sb-git-'));
    try {
      const git = (args: string[]) =>
        execFileSync('git', args, {
          cwd: dir,
          env: {
            ...process.env,
            GIT_AUTHOR_NAME: 'Test',
            GIT_AUTHOR_EMAIL: 'test@example.com',
            GIT_COMMITTER_NAME: 'Test',
            GIT_COMMITTER_EMAIL: 'test@example.com',
          },
          stdio: 'ignore',
        });

      git(['init', '-b', 'main']);
      writeFileSync(join(dir, 'a.txt'), 'line1\nline2\n');
      git(['add', 'a.txt']);
      git(['commit', '-m', 'init']);

      const cleanState: StatuslineState = { thread: { workspace: { cwd: dir } } };
      expect(gitSegment.enabled(cleanState)).toBe(true);
      expect(lineText(gitSegment.render(cleanState).compact)).toBe('main · clean');

      clearGitCache();
      writeFileSync(join(dir, 'a.txt'), 'line1\nline2\nline3\n');
      const dirtyCard = gitSegment.render(cleanState);
      expect(lineText(dirtyCard.compact)).toContain('main · 1m +1');
      expect(lineText(dirtyCard.lines[1]!)).toContain('1 modified · +1 -0');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
