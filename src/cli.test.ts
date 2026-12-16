import { describe, it, expect } from 'vitest';
import { spawnSync } from 'child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';

const CLI = join(import.meta.dirname, '..', 'dist', 'cli.js');
const PKG_VERSION = JSON.parse(
  readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'),
).version as string;

function runCli(args: string[], codexHome: string) {
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      CODEX_HOME: codexHome,
      CODEX_STATUSBLOCKS_NO_UPDATE: '1',
    },
  });
}

describe('cli', () => {
  it('prints package version and help output', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'codex-sb-cli-'));
    try {
      const ver = runCli(['--version'], tmp);
      expect(ver.status).toBe(0);
      expect(ver.stdout.trim()).toBe(PKG_VERSION);

      const help = runCli(['help'], tmp);
      expect(help.status).toBe(0);
      expect(help.stdout).toContain('codex-statusblocks init');
      expect(help.stdout).toContain('rounded');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('renders preview without error for rounded and open styles', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'codex-sb-prev-'));
    try {
      const rounded = runCli(['preview', '--border', 'rounded'], tmp);
      expect(rounded.status).toBe(0);
      expect(rounded.stdout).toContain('╭─ context');
      expect(rounded.stdout).toContain('GPT-6.3 Astra');

      const open = runCli(['preview', '--border=open'], tmp);
      expect(open.status).toBe(0);
      expect(open.stdout).toContain('[border: open');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('installs, updates with downgrade guard, sweeps stale files, and uninstalls cleanly', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'codex-sb-init-'));
    try {
      const cfgPath = join(tmp, 'config.toml');
      writeFileSync(cfgPath, '[features]\ngoals = true\n\n[tui]\nscreen_reader_detection_done = true\n');

      const init = runCli(['init'], tmp);
      expect(init.status).toBe(0);
      expect(readFileSync(join(tmp, 'statusblocks', '.version'), 'utf8').trim()).toBe(PKG_VERSION);
      expect(existsSync(join(tmp, 'statusblocks', 'index.js'))).toBe(true);
      expect(existsSync(join(tmp, 'statusblocks', 'cli.test.js'))).toBe(false);

      const wired = readFileSync(cfgPath, 'utf8');
      expect(wired).toContain('tui_extensions_statusline = true');
      expect(wired).toContain('[mcp_servers.codex-statusblocks]');
      expect(wired).toContain('status_line_provider = { server = "codex-statusblocks", tool = "statusline" }');

      // Stale file sweep on update
      const stale = join(tmp, 'statusblocks', 'stale-legacy.js');
      writeFileSync(stale, '// stale');
      const upd = runCli(['update'], tmp);
      expect(upd.status).toBe(0);
      expect(existsSync(stale)).toBe(false);

      // Downgrade guard refuses overwriting a newer stamped install without --force
      writeFileSync(join(tmp, 'statusblocks', '.version'), '99.0.0');
      const guarded = runCli(['update'], tmp);
      expect(guarded.status).toBe(0);
      expect(guarded.stdout).toContain('Kept:');
      expect(readFileSync(join(tmp, 'statusblocks', '.version'), 'utf8').trim()).toBe('99.0.0');

      const forced = runCli(['update', '--force'], tmp);
      expect(forced.status).toBe(0);
      expect(readFileSync(join(tmp, 'statusblocks', '.version'), 'utf8').trim()).toBe(PKG_VERSION);

      // Uninstall reverts config cleanly
      const uninst = runCli(['uninstall'], tmp);
      expect(uninst.status).toBe(0);
      const after = readFileSync(cfgPath, 'utf8');
      expect(after).not.toContain('[mcp_servers.codex-statusblocks]');
      expect(after).toContain('status_line_provider = "default"');
      expect(after).toContain('goals = true');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
