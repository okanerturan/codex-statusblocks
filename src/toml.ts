/**
 * Surgical, zero-dependency TOML editor for ~/.codex/config.toml.
 * Preserves existing sections, comments, ordering, and formatting while
 * idempotently wiring or removing codex-statusblocks.
 */

const SECTION_HEADER_RE = /^\s*\[([^\]]+)\]\s*(?:#.*)?$/;

function escapeTomlString(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function normalizeSectionHeader(line: string): string | null {
  const m = SECTION_HEADER_RE.exec(line);
  if (!m?.[1]) return null;
  return m[1].trim();
}

function findSectionRange(lines: string[], targetSection: string): { start: number; end: number } | null {
  for (let i = 0; i < lines.length; i++) {
    const header = normalizeSectionHeader(lines[i]!);
    if (header === targetSection) {
      let end = i + 1;
      while (end < lines.length && normalizeSectionHeader(lines[end]!) === null) {
        end++;
      }
      return { start: i, end };
    }
  }
  return null;
}

function setKeyInSection(lines: string[], section: string, key: string, rawValue: string): string[] {
  const out = [...lines];
  const keyRe = new RegExp(`^\\s*${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*=`);
  const range = findSectionRange(out, section);

  if (range) {
    for (let i = range.start + 1; i < range.end; i++) {
      if (keyRe.test(out[i]!)) {
        out[i] = `${key} = ${rawValue}`;
        return out;
      }
    }
    // Insert right before trailing blank lines of the section
    let insertAt = range.end;
    while (insertAt > range.start + 1 && out[insertAt - 1]!.trim() === '') {
      insertAt--;
    }
    out.splice(insertAt, 0, `${key} = ${rawValue}`);
    return out;
  }

  // Section missing — append cleanly at the end
  while (out.length > 0 && out[out.length - 1]!.trim() === '') {
    out.pop();
  }
  if (out.length > 0) out.push('');
  out.push(`[${section}]`, `${key} = ${rawValue}`);
  return out;
}

function removeSectionAndSubsections(lines: string[], section: string): string[] {
  const out: string[] = [];
  let skipping = false;

  for (let i = 0; i < lines.length; i++) {
    const header = normalizeSectionHeader(lines[i]!);
    if (header !== null) {
      skipping = header === section || header.startsWith(`${section}.`);
    }
    if (!skipping) {
      out.push(lines[i]!);
    }
  }

  // Collapse excess blank lines created by removal
  const cleaned: string[] = [];
  let blanks = 0;
  for (const line of out) {
    if (line.trim() === '') {
      blanks++;
      if (blanks <= 1) cleaned.push(line);
    } else {
      blanks = 0;
      cleaned.push(line);
    }
  }
  return cleaned;
}

export function applyCodexConfig(
  content: string,
  scriptPath: string,
  serverName = 'codex-statusblocks',
  toolName = 'statusline',
): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const normalizedPath = scriptPath.replace(/\\/g, '/');
  let lines = content.length > 0 ? content.replace(/\r\n/g, '\n').split('\n') : [];
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();

  // 1. Enable experimental custom statusline extension support
  lines = setKeyInSection(lines, 'features', 'tui_extensions_statusline', 'true');

  // 2. Register stdio MCP server under [mcp_servers.<serverName>]
  const mcpSection = `mcp_servers.${serverName}`;
  lines = setKeyInSection(lines, mcpSection, 'command', '"node"');
  lines = setKeyInSection(lines, mcpSection, 'args', `["${escapeTomlString(normalizedPath)}"]`);

  // 3. Point [tui] status_line_provider at our MCP tool
  const providerVal = `{ server = "${escapeTomlString(serverName)}", tool = "${escapeTomlString(toolName)}" }`;
  lines = setKeyInSection(lines, 'tui', 'status_line_provider', providerVal);

  return lines.join(eol) + eol;
}

export function removeCodexConfig(
  content: string,
  serverName = 'codex-statusblocks',
): string {
  if (!content.trim()) return content;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  let lines = content.replace(/\r\n/g, '\n').split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();

  // 1. Remove [mcp_servers.<serverName>] and any sub-tables
  lines = removeSectionAndSubsections(lines, `mcp_servers.${serverName}`);

  // 2. Revert status_line_provider under [tui] if it points to our server
  const tuiRange = findSectionRange(lines, 'tui');
  if (tuiRange) {
    for (let i = tuiRange.start + 1; i < tuiRange.end; i++) {
      if (
        /^\s*status_line_provider\s*=/.test(lines[i]!) &&
        lines[i]!.includes(`"${serverName}"`)
      ) {
        lines[i] = 'status_line_provider = "default"';
        break;
      }
    }
  }

  while (lines.length > 0 && lines[lines.length - 1]!.trim() === '') {
    lines.pop();
  }
  return lines.length > 0 ? lines.join(eol) + eol : '';
}
