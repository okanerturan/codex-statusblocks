import { describe, it, expect } from 'vitest';
import { handleMcpLine, STATUSLINE_TOOL_NAME, STATUSLINE_URI } from './mcp.js';
import { validateUiTree } from './ui.js';

const OPTS = {
  version: '0.1.0',
  getConfig: () => ({ border: 'rounded' as const }),
};

describe('MCP stdio protocol', () => {
  it('handles initialize, notifications, ping, tools/list, and resources/list', () => {
    const init = handleMcpLine(
      JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }),
      OPTS,
    );
    expect(init?.id).toBe(1);
    expect((init?.result as any).capabilities).toEqual({ tools: {}, resources: {} });

    // Notification without id produces no response
    const notif = handleMcpLine(
      JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }),
      OPTS,
    );
    expect(notif).toBeNull();

    const ping = handleMcpLine(JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }), OPTS);
    expect(ping?.result).toEqual({});

    const tools = handleMcpLine(JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' }), OPTS);
    const toolList = (tools?.result as any).tools;
    expect(toolList).toHaveLength(1);
    expect(toolList[0].name).toBe(STATUSLINE_TOOL_NAME);
    expect(toolList[0]._meta['openai/ui'].entrypoints).toEqual([
      { type: 'statusline', resourceUri: STATUSLINE_URI },
    ]);

    const resources = handleMcpLine(JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'resources/list' }), OPTS);
    expect((resources?.result as any).resources[0].uri).toBe(STATUSLINE_URI);
  });

  it('renders a valid Codex UiTree JSON payload on resources/read', () => {
    const req = {
      jsonrpc: '2.0',
      id: 42,
      method: 'resources/read',
      params: {
        uri: STATUSLINE_URI,
        _meta: {
          'com.openai/codex-statusline-state': {
            app: { cli_version: '0.177.4', ui_extensions_version: 1 },
            account: {
              rate_limits: [
                {
                  limit_id: 'codex',
                  limit_name: null,
                  primary_limit: { used_percent: 30, window_minutes: 300, resets_at: Math.floor(Date.now() / 1000) + 3600 },
                  secondary_limit: { used_percent: 12, window_minutes: 10080, resets_at: Math.floor(Date.now() / 1000) + 200000 },
                },
              ],
            },
            thread: {
              id: 'thr_123',
              agent: { state: 'working' },
              model: { id: 'gpt-6.3-astra', display_name: 'GPT-6.3 Astra', reasoning_level: 'xhigh', provider: 'openai' },
              workspace: { cwd: '/tmp' },
              usage: { context: { context_window_size: 256000, used_tokens: 128000, used_percentage: 50 } },
            },
          },
        },
      },
    };

    const reply = handleMcpLine(JSON.stringify(req), OPTS);
    expect(reply?.error).toBeUndefined();
    const contents = (reply?.result as any).contents;
    expect(contents).toHaveLength(1);
    expect(contents[0].uri).toBe(STATUSLINE_URI);
    expect(contents[0].mimeType).toBe('application/json');

    const tree = JSON.parse(contents[0].text);
    const stats = validateUiTree(tree);
    expect(stats.valid).toBe(true);
    expect(contents[0].text).toContain('GPT-6.3 Astra');
    expect(contents[0].text).toContain('50%');
    expect(contents[0].text).toContain('WORKING');
  });

  it('returns standard JSON-RPC errors for bad JSON, unknown methods, and unknown URIs', () => {
    expect(handleMcpLine('not json', OPTS)?.error?.code).toBe(-32700);
    expect(handleMcpLine(JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'nope' }), OPTS)?.error?.code).toBe(-32601);
    expect(
      handleMcpLine(
        JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'resources/read', params: { uri: 'ui://wrong/uri' } }),
        OPTS,
      )?.error?.code,
    ).toBe(-32602);
  });
});
