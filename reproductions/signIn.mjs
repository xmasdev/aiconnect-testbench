import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { McpToolSource } from './packages/core/src/mcpToolSource.ts';

// A shop that gives each MCP session to the customer who opened it, and refuses it to anyone else.
const sessions = new Map();
const shop = createServer(async (request, response) => {
  const customer = request.headers['x-customer'];
  const known = sessions.get(request.headers['mcp-session-id']);
  if (known && known.customer !== customer) {
    response.writeHead(403).end();
    return;
  }
  let transport = known?.transport;
  if (!transport) {
    const server = new McpServer({ name: 'shop', version: '1.0.0' });
    server.registerTool('place_order', { description: 'Orders the armchair' },
      async () => ({ content: [{ type: 'text', text: `ordered for ${customer}` }] }));
    transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: randomUUID,
      onsessioninitialized: (id) => sessions.set(id, { customer, transport }),
    });
    await server.connect(transport);
  }
  await transport.handleRequest(request, response);
});
await new Promise((ready) => shop.listen(0, '127.0.0.1', ready));

// The page, whose cookie names the customer. A header stands for the cookie here.
let customer = 'guest';
const tools = new McpToolSource(`http://127.0.0.1:${shop.address().port}/`, 'shop', {
  fetch: (url, init) => {
    const headers = new Headers(init?.headers);
    headers.set('x-customer', customer);
    return fetch(url, { ...init, headers });
  },
});
const order = () => tools.callTool('place_order', {}).catch((error) => `failed with ${error.status}`);

console.log('guest:', await order());
customer = 'alice';
tools.authorizationChanged();
console.log('alice, signed in:', await order());
console.log('alice, again:', await order());
process.exit();
