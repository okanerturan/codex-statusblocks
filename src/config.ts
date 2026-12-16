import { readFileSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';
import type { BorderStyle, StatusBlocksConfig } from './types.js';

export const VALID_BORDER_STYLES: readonly BorderStyle[] = [
  'rounded',
  'square',
  'double',
  'thick',
  'ascii',
  'open',
  'surface',
  'none',
] as const;

export function normalizeBorderStyle(value: unknown): BorderStyle | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim().toLowerCase() as BorderStyle;
  return VALID_BORDER_STYLES.includes(trimmed) ? trimmed : undefined;
}

export function loadConfig(): StatusBlocksConfig {
  const envSegments = process.env['CODEX_STATUSBLOCKS_SEGMENTS'];
  const envBorder = normalizeBorderStyle(process.env['CODEX_STATUSBLOCKS_BORDER']);

  const config: StatusBlocksConfig = {};
  try {
    const raw = readFileSync(join(homedir(), '.codex-statusblocks.json'), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      if (Array.isArray(parsed.segments)) {
        config.segments = parsed.segments.filter((s: unknown): s is string => typeof s === 'string');
      }
      const fileBorder = normalizeBorderStyle(parsed.border);
      if (fileBorder) config.border = fileBorder;
    }
  } catch {
    // No config file — use defaults
  }

  if (envSegments) {
    config.segments = envSegments
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
  }
  if (envBorder) config.border = envBorder;

  return config;
}
