import { describe, it, expect } from 'vitest';
import { applyCodexConfig, removeCodexConfig } from './toml.js';

const SAMPLE_CONFIG = `model = "gpt-6.3-astra"
model_reasoning_effort = "xhigh"

[features]
goals = true
hooks = true

[mcp_servers.node_repl]
command = "/usr/bin/node"
args = []

[mcp_servers.node_repl.env]
FOO = "bar"

[tui]
screen_reader_detection_done = true

[tui.model_availability_nux]
"gpt-6.1-sol" = 4
`;

describe('toml config wiring', () => {
  it('wires features, mcp_servers, and tui provider without disturbing sibling sections or sub-tables', () => {
    const out = applyCodexConfig(SAMPLE_CONFIG, '/Users/okan/.codex/statusblocks/index.js');

    expect(out).toContain('tui_extensions_statusline = true');
    expect(out).toContain('[mcp_servers.codex-statusblocks]');
    expect(out).toContain('command = "node"');
    expect(out).toContain('args = ["/Users/okan/.codex/statusblocks/index.js"]');
    expect(out).toContain('status_line_provider = { server = "codex-statusblocks", tool = "statusline" }');

    // Sibling sub-tables and unrelated keys must remain intact
    expect(out).toContain('[mcp_servers.node_repl.env]\nFOO = "bar"');
    expect(out).toContain('[tui.model_availability_nux]\n"gpt-6.1-sol" = 4');
    expect(out).toContain('screen_reader_detection_done = true');

    // Idempotent when applied twice
    expect(applyCodexConfig(out, '/Users/okan/.codex/statusblocks/index.js')).toBe(out);
  });

  it('creates all required sections cleanly on an empty config', () => {
    const out = applyCodexConfig('', 'C:\\Users\\Test User\\.codex\\statusblocks\\index.js');
    expect(out).toContain('[features]\ntui_extensions_statusline = true');
    expect(out).toContain('args = ["C:/Users/Test User/.codex/statusblocks/index.js"]');
    expect(out).toContain('[tui]\nstatus_line_provider = { server = "codex-statusblocks", tool = "statusline" }');
  });

  it('removes mcp_servers entry and reverts tui provider on uninstall', () => {
    const wired = applyCodexConfig(SAMPLE_CONFIG, '/Users/okan/.codex/statusblocks/index.js');
    const reverted = removeCodexConfig(wired);

    expect(reverted).not.toContain('[mcp_servers.codex-statusblocks]');
    expect(reverted).toContain('status_line_provider = "default"');
    expect(reverted).toContain('[mcp_servers.node_repl.env]\nFOO = "bar"');
    expect(reverted).toContain('[tui.model_availability_nux]\n"gpt-6.1-sol" = 4');
  });
});
