import type { StatusBlocksConfig, StatuslineState } from './types.js';
import { renderStatuslineTree } from './render.js';

export const STATUSLINE_URI = 'ui://codex-statusblocks/footer';
export const STATUSLINE_TOOL_NAME = 'statusline';
export const STATUSLINE_SERVER_NAME = 'codex-statusblocks';
const PROTOCOL_VERSION = '2025-06-18';

export const STATUSLINE_TOOL = {
  name: STATUSLINE_TOOL_NAME,
  title: 'Statusblocks',
  description: 'Block-based Codex status line with context, model, rate limits, state, and git telemetry.',
  inputSchema: { type: 'object', properties: {} },
  _meta: {
    'openai/ui': {
      entrypoints: [{ type: 'statusline', resourceUri: STATUSLINE_URI }],
    },
  },
};

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: unknown;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

export interface McpHandlerOptions {
  version: string;
  getConfig: () => StatusBlocksConfig;
}

class RpcError extends Error {
  constructor(
    public readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

function dispatch(
  method: string,
  params: Record<string, unknown>,
  opts: McpHandlerOptions,
): unknown {
  switch (method) {
    case 'initialize': {
      const requested = typeof params.protocolVersion === 'string' ? params.protocolVersion : PROTOCOL_VERSION;
      return {
        protocolVersion: requested || PROTOCOL_VERSION,
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: STATUSLINE_SERVER_NAME, version: opts.version },
      };
    }
    case 'ping':
      return {};
    case 'tools/list':
      return { tools: [STATUSLINE_TOOL] };
    case 'tools/call':
      if (params.name !== STATUSLINE_TOOL_NAME) {
        throw new RpcError(-32602, `Unknown tool name: ${String(params.name ?? '')}`);
      }
      return {
        content: [{ type: 'text', text: `The statusline resource is ${STATUSLINE_URI}.` }],
      };
    case 'resources/list':
      return {
        resources: [
          { name: 'footer', uri: STATUSLINE_URI, mimeType: 'application/json' },
        ],
      };
    case 'resources/templates/list':
      return { resourceTemplates: [] };
    case 'resources/read': {
      if (params.uri !== STATUSLINE_URI) {
        throw new RpcError(-32602, `Unknown resource URI: ${String(params.uri ?? '')}`);
      }
      const meta =
        params._meta && typeof params._meta === 'object' && !Array.isArray(params._meta)
          ? (params._meta as Record<string, unknown>)
          : {};
      const rawState = meta['com.openai/codex-statusline-state'];
      const state: StatuslineState =
        rawState && typeof rawState === 'object' && !Array.isArray(rawState)
          ? (rawState as StatuslineState)
          : {};

      const tree = renderStatuslineTree(state, opts.getConfig());
      return {
        contents: [
          {
            uri: STATUSLINE_URI,
            mimeType: 'application/json',
            text: JSON.stringify(tree),
          },
        ],
      };
    }
    default:
      throw new RpcError(-32601, `Method not found: ${method}`);
  }
}

/**
 * Handle one newline-delimited JSON-RPC 2.0 MCP message.
 * Returns null for notifications (requests without an `id`) that require no response.
 */
export function handleMcpLine(line: string, opts: McpHandlerOptions): JsonRpcResponse | null {
  let req: unknown;
  try {
    req = JSON.parse(line);
  } catch {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error' },
    };
  }

  if (!req || typeof req !== 'object' || Array.isArray(req)) {
    return {
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Invalid request' },
    };
  }

  const obj = req as JsonRpcRequest;
  if (typeof obj.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id: obj.id ?? null,
      error: { code: -32600, message: 'Invalid request' },
    };
  }

  // JSON-RPC notifications omit `id` and must not produce a reply
  if (!('id' in obj)) {
    return null;
  }

  const id = obj.id ?? null;
  const params =
    obj.params && typeof obj.params === 'object' && !Array.isArray(obj.params)
      ? obj.params
      : {};

  try {
    const result = dispatch(obj.method, params, opts);
    return { jsonrpc: '2.0', id, result };
  } catch (err) {
    if (err instanceof RpcError) {
      return { jsonrpc: '2.0', id, error: { code: err.code, message: err.message } };
    }
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err instanceof Error ? err.message : 'Internal error' },
    };
  }
}
