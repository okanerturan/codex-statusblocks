#!/usr/bin/env node

import { existsSync, readFileSync, realpathSync, writeFileSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import { fileURLToPath } from 'url';
import { loadConfig } from './config.js';
import { handleMcpLine } from './mcp.js';
import { spawnDetached } from './spawn.js';
import type { StatusBlocksConfig } from './types.js';

const AUTO_UPDATE_INTERVAL = 86400000; // 24 hours
const CONFIG_RELOAD_MS = 2000;

function readPackageVersion(): string {
  try {
    const stamp = readFileSync(new URL('./.version', import.meta.url), 'utf8').trim();
    if (stamp) return stamp;
  } catch { /* fall back to package.json */ }
  try {
    const manifest = JSON.parse(
      readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
    ) as { version?: unknown };
    if (typeof manifest.version === 'string' && manifest.version.trim()) {
      return manifest.version.trim();
    }
  } catch { /* fallback */ }
  return '0.1.0';
}

function maybeAutoUpdate(): void {
  if (process.env['CODEX_STATUSBLOCKS_NO_UPDATE']) return;
  try {
    const dir = join(homedir(), '.codex', 'statusblocks');
    if (!existsSync(dir)) return;

    const checkFile = join(dir, '.last-update-check');
    let lastCheck = 0;
    try { lastCheck = parseInt(readFileSync(checkFile, 'utf8'), 10) || 0; } catch { /* missing */ }
    if (Date.now() - lastCheck < AUTO_UPDATE_INTERVAL) return;

    writeFileSync(checkFile, String(Date.now()));
    spawnDetached(process.execPath, [join(dir, 'update-check.js')]);
  } catch { /* best-effort */ }
}

const version = readPackageVersion();
let cachedConfig: { ts: number; value: StatusBlocksConfig } | null = null;

function getConfig(): StatusBlocksConfig {
  const now = Date.now();
  if (cachedConfig && now - cachedConfig.ts <= CONFIG_RELOAD_MS) {
    return cachedConfig.value;
  }
  const value = loadConfig();
  cachedConfig = { ts: now, value };
  return value;
}

export function startMcpServer(): void {
  maybeAutoUpdate();

  let buffer = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk: string) => {
    buffer += chunk;
    let nl = buffer.indexOf('\n');
    while (nl !== -1) {
      const line = buffer.slice(0, nl).trim();
      buffer = buffer.slice(nl + 1);
      if (line) {
        const reply = handleMcpLine(line, { version, getConfig });
        if (reply !== null) {
          process.stdout.write(JSON.stringify(reply) + '\n');
        }
      }
      nl = buffer.indexOf('\n');
    }
  });

  process.stdin.on('end', () => {
    const tail = buffer.trim();
    if (tail) {
      const reply = handleMcpLine(tail, { version, getConfig });
      if (reply !== null) {
        process.stdout.write(JSON.stringify(reply) + '\n');
      }
    }
  });
}

// Start directly when executed as the entrypoint (e.g. `node ~/.codex/statusblocks/index.js`)
const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return process.argv[1].endsWith('index.js') || process.argv[1].endsWith('index.ts');
  }
})();
if (isMain) {
  startMcpServer();
}
