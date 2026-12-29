// A small MCP server that runs inside the page. AI Connect's `McpToolSource` speaks real MCP to it over Streamable
// HTTP; only the network is missing, since the page's `fetch` hands each request straight to the server.

import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';

export interface ShopTool {
  name: string;
  description: string;
  argument: string;
  readOnly: boolean;
  run: (value: string) => Promise<string> | string;
}

function serverOf(tools: ShopTool[]): Server {
  const server = new Server({ name: 'bench-shop', version: '1.0.0' }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map(({ name, description, argument, readOnly }) => ({
      name, description,
      inputSchema: { type: 'object' as const, properties: { [argument]: { type: 'string' } }, required: [argument] },
      annotations: { readOnlyHint: readOnly },
    })),
  }));
  server.setRequestHandler(CallToolRequestSchema, async ({ params }) => {
    const tool = tools.find(({ name }) => name === params.name);
    if (!tool) {
      return { isError: true, content: [{ type: 'text', text: `Unknown tool ${params.name}` }] };
    }
    return { content: [{ type: 'text', text: await tool.run(String(params.arguments?.[tool.argument] ?? '')) }] };
  });
  return server;
}

// The `fetch` for `McpToolSource`. The server keeps no session, so each request gets a server of its own.
export function shopFetch(tools: ShopTool[]) {
  return async (url: string | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(url, init);
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined, enableJsonResponse: true,
    });
    await serverOf(tools).connect(transport);
    return transport.handleRequest(request);
  };
}

// The same server with sessions. Each session belongs to the customer who opened it, and a request on it from anyone
// else gets a 403.
export function sessionShopFetch(customerNow: () => string, toolsOf: (customer: string) => ShopTool[]) {
  const sessions = new Map<string, { customer: string; transport: WebStandardStreamableHTTPServerTransport }>();
  return async (url: string | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(url, init);
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { Allow: 'POST' } });
    }
    const customer = customerNow();
    const id = request.headers.get('mcp-session-id');
    if (id) {
      const known = sessions.get(id);
      if (known?.customer === customer) {
        return known.transport.handleRequest(request);
      }
      return new Response(null, { status: known ? 403 : 404 });
    }
    const transport: WebStandardStreamableHTTPServerTransport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: () => crypto.randomUUID(), enableJsonResponse: true,
      onsessioninitialized: (made) => void sessions.set(made, { customer, transport }),
    });
    await serverOf(toolsOf(customer)).connect(transport);
    return transport.handleRequest(request);
  };
}

export const SHOP_URL = 'https://shop.example/mcp';
