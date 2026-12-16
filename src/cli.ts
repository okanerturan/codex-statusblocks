#!/usr/bin/env node

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { basename, dirname, join, sep } from 'path';
import { homedir } from 'os';
import { fileURLToPath } from 'url';
import { loadConfig, normalizeBorderStyle } from './config.js';
import { renderStatuslineTree } from './render.js';
import { applyCodexConfig, removeCodexConfig } from './toml.js';
import { renderUiTreeToAnsi, validateUiTree } from './ui.js';
import { isNewerVersion, isValidVersion } from './version.js';
import { startMcpServer } from './index.js';
import type { BorderStyle, StatuslineState } from './types.js';

const PACKAGE_VERSION: string = (() => {
  const manifest = JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
  ) as { version?: unknown };
  if (typeof manifest.version !== 'string' || !isValidVersion(manifest.version)) {
    throw new Error('package.json contains an invalid version');
  }
  return manifest.version;
})();

const VERSION_STAMP = '.version';
const KEEP_FILES = new Set(['.last-update-check', VERSION_STAMP]);

const ESC = '\x1b[';
const c = {
  reset: `${ESC}0m`,
  bold: `${ESC}1m`,
  dim: `${ESC}2m`,
  green: `${ESC}32m`,
  cyan: `${ESC}36m`,
  brand: `${ESC}38;2;16;163;127m`,
};

function paint(text: string, ...codes: string[]): string {
  return codes.join('') + text + c.reset;
}

function codexHome(): string {
  return process.env['CODEX_HOME'] || join(homedir(), '.codex');
}

function codexConfigPath(): string {
  return join(codexHome(), 'config.toml');
}

function installDir(): string {
  return join(codexHome(), 'statusblocks');
}

function serverEntryPath(dest: string): string {
  return join(dest, 'index.js').split(sep).join('/');
}

function isInstallable(path: string): boolean {
  return !/\.test\./.test(basename(path));
}

function installedVersion(dest: string): string {
  try {
    return readFileSync(join(dest, VERSION_STAMP), 'utf8').trim();
  } catch {
    return '';
  }
}

function installFiles(): string {
  const dest = installDir();
  const distDir = dirname(fileURLToPath(import.meta.url));
  mkdirSync(dest, { recursive: true });
  cpSync(distDir, dest, { recursive: true, force: true, filter: isInstallable });
  for (const rel of readdirSync(dest, { recursive: true }) as string[]) {
    if (KEEP_FILES.has(rel)) continue;
    if (existsSync(join(distDir, rel)) && isInstallable(rel)) continue;
    rmSync(join(dest, rel), { recursive: true, force: true });
  }
  writeFileSync(join(dest, VERSION_STAMP), PACKAGE_VERSION);
  return dest;
}

function readCodexConfig(): string {
  try {
    return readFileSync(codexConfigPath(), 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return '';
    throw err;
  }
}

function writeCodexConfig(content: string): void {
  const file = codexConfigPath();
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function runInit(): void {
  console.log(`\n${paint('codex-statusblocks', c.brand, c.bold)} setup\n`);
  try {
    const dest = installFiles();
    const entry = serverEntryPath(dest);
    const prev = readCodexConfig();
    const next = applyCodexConfig(prev, entry);
    writeCodexConfig(next);

    console.log(`  Installed: ${paint(`node "${entry}"`, c.green)}`);
    console.log(`  Files:     ${paint(dest, c.dim)}`);
    console.log(`  Config:    ${paint(codexConfigPath(), c.dim)}`);
    console.log(`  Enabled:   ${paint('features.tui_extensions_statusline = true', c.dim)}`);
    console.log(`  Provider:  ${paint('tui.status_line_provider = { server = "codex-statusblocks", tool = "statusline" }', c.dim)}`);
    console.log(`\n  Restart Codex CLI to activate, or switch anytime with ${paint('/statusline', c.cyan)}.`);
    console.log(`  Run ${paint('npx codex-statusblocks update', c.cyan)} to update later.\n`);
  } catch (err) {
    console.error(`  Error: Could not configure ${codexConfigPath()}`);
    console.error(`  ${err instanceof Error ? err.message : err}\n`);
    process.exit(1);
  }
}

function runUpdate(force: boolean): void {
  console.log(`\n${paint('codex-statusblocks', c.brand, c.bold)} update\n`);
  try {
    const installed = installedVersion(installDir());
    if (!force && isNewerVersion(installed, PACKAGE_VERSION)) {
      console.log(`  Kept:     installed ${paint(installed, c.green)} is newer than this package (${PACKAGE_VERSION})`);
      console.log(`  ${paint('Run with --force to downgrade.', c.dim)}\n`);
      return;
    }

    const dest = installFiles();
    console.log(`  Updated:  ${paint(dest, c.green)}`);

    try {
      const prev = readCodexConfig();
      if (prev.includes('codex-statusblocks')) {
        const entry = serverEntryPath(dest);
        const next = applyCodexConfig(prev, entry);
        if (next !== prev) {
          writeCodexConfig(next);
          console.log(`  Config:   ${paint(codexConfigPath(), c.cyan)}`);
        }
      }
    } catch { /* best-effort config migration */ }

    console.log();
  } catch (err) {
    console.error(`  Error: ${err instanceof Error ? err.message : err}\n`);
    process.exit(1);
  }
}

function runUninstall(): void {
  try {
    const prev = readCodexConfig();
    if (prev) {
      const next = removeCodexConfig(prev);
      writeCodexConfig(next);
    }
    console.log(paint('✓ codex-statusblocks uninstalled and reverted to built-in Codex status line', c.green));
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : err}`);
    process.exit(1);
  }
}

function parseBorderFlag(argv: string[]): BorderStyle | undefined {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--border' || arg === '-b') {
      const next = argv[i + 1];
      if (next) return normalizeBorderStyle(next);
    } else if (arg && arg.startsWith('--border=')) {
      return normalizeBorderStyle(arg.slice('--border='.length));
    }
  }
  return undefined;
}

function runPreview(borderOverride?: BorderStyle): void {
  const config = loadConfig();
  if (borderOverride) config.border = borderOverride;
  const nowSec = Math.floor(Date.now() / 1000);

  const mockState: StatuslineState = {
    app: { cli_version: '0.177.4', ui_extensions_version: 1, display_mode: 'standard' },
    account: {
      rate_limits: [
        {
          limit_id: 'codex',
          limit_name: null,
          primary_limit: { used_percent: 24, window_minutes: 300, resets_at: nowSec + 2 * 3600 + 14 * 60 },
          secondary_limit: { used_percent: 8, window_minutes: 10080, resets_at: nowSec + 5 * 86400 + 12 * 3600 },
        },
      ],
    },
    thread: {
      id: 'preview-thread',
      name: 'Preview',
      agent: { state: 'ready' },
      model: {
        id: 'gpt-6.3-astra',
        display_name: 'GPT-6.3 Astra',
        provider: 'openai',
        reasoning_level: 'xhigh',
        service_tier: 'priority',
        service_tier_display_name: 'priority',
      },
      workspace: { cwd: process.cwd() },
      usage: {
        context: {
          context_window_size: 256000,
          used_tokens: 108000,
          used_percentage: 42.2,
        },
      },
      permissions: { type: 'disabled', display_name: 'full access' },
    },
  };

  const styleLabel = config.border ?? 'rounded';
  const tree = renderStatuslineTree(mockState, config);
  const stats = validateUiTree(tree);

  console.log(
    `\n${paint('codex-statusblocks', c.bold, c.brand)} preview ${paint(`[border: ${styleLabel} · ${stats.nodes}/256 nodes · depth ${stats.maxDepth}/16 · ${stats.jsonBytes} B]`, c.dim)}\n`,
  );
  for (const width of [140, 120, 90]) {
    console.log(paint('─'.repeat(Math.min(width, 120)), c.dim));
    console.log(`${width} cols (3-row Codex footer budget):`);
    console.log(renderUiTreeToAnsi(tree, width, 3));
    console.log();
  }
}

function showHelp(): void {
  console.log(`
${paint('codex-statusblocks', c.bold, c.brand)} — block-based MCP status line provider for OpenAI Codex CLI

${paint('Usage:', c.bold)}
  codex-statusblocks init                        Install MCP provider into ~/.codex/config.toml
  codex-statusblocks update                      Update installed files (--force to downgrade)
  codex-statusblocks preview [--border <style>]  Preview with mock data at various widths
  codex-statusblocks serve                       Run the stdio MCP server directly
  codex-statusblocks uninstall                   Revert Codex to its built-in status line
  codex-statusblocks --version                   Print the package version
  codex-statusblocks help                        Show this help

${paint('Blocks:', c.bold)}
  context    Context window fill bar, percentage, used/total tokens
  model      Model name, reasoning effort, directory, tier, cost, CLI version
  usage      5-hour and 7-day rate limit utilization with reset countdowns
  state      Agent run state pill (READY/WORKING/THINKING/WAITING)
  git        Branch, staged/modified counts, lines added/removed

${paint('Borders:', c.bold)}
  rounded (default, 3-row box), square, double, thick, ascii
  open (3-row top-bordered, 2 content lines), surface (2-row tinted cards), none

${paint('Customize:', c.bold)}
  ~/.codex-statusblocks.json:  { "segments": ["context", "model", "usage", "state", "git"], "border": "rounded" }
  Env vars:                    CODEX_STATUSBLOCKS_SEGMENTS=context,model,usage,git
                               CODEX_STATUSBLOCKS_BORDER=rounded|open|surface|square|double|thick|ascii|none
  CLI flags:                   --border, -b <style>
`);
}

const argv = process.argv.slice(2);
const borderFlag = parseBorderFlag(argv);
if (borderFlag) {
  process.env['CODEX_STATUSBLOCKS_BORDER'] = borderFlag;
}

const firstPositional = argv.find(arg => !arg.startsWith('-'));
switch (firstPositional) {
  case 'init': runInit(); break;
  case 'update': runUpdate(argv.includes('--force')); break;
  case 'preview': runPreview(borderFlag); break;
  case 'uninstall': runUninstall(); break;
  case 'serve': startMcpServer(); break;
  case 'help': showHelp(); break;
  case undefined:
    if (argv.includes('--version') || argv.includes('-v')) {
      console.log(PACKAGE_VERSION);
    } else if (argv.includes('--help') || argv.includes('-h')) {
      showHelp();
    } else if (process.stdin.isTTY) {
      showHelp();
    } else {
      startMcpServer();
    }
    break;
  default:
    if (process.stdin.isTTY) {
      showHelp();
    } else {
      startMcpServer();
    }
}
