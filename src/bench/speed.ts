// Five lookups in one answer, and when each one ran. A model often asks for several at once, such as one per product
// to compare. Run together they take as long as the slowest; run in turn the visitor waits for their sum.

import { McpToolSource, runConversation } from '@tensorpass/aiconnect';
import type { AiConnect } from '@tensorpass/aiconnect';
import { runConversation as runChanged } from 'aiconnect-changed';
import { SYSTEM } from './adapter.ts';
import type { Adapter } from './adapter.ts';
import { SHOP_URL, shopFetch } from './shopServer.ts';

export const SPEED_CITIES = ['Paris', 'Rome', 'Oslo', 'Delhi', 'Lima'];
const QUESTION = `Compare the weather in ${SPEED_CITIES.join(', ')}.`;
const TOOL = { name: 'get_weather', description: 'Gives the temperature in a city right now.', argument: 'city' };

export interface Span {
  city: string;
  start: number;
  end: number;
}

export interface SpeedResult {
  id: string;
  name: string;
  spans: Span[];
  // From the first lookup's start to the last one's end.
  total: number;
}

interface Clock {
  spans: Span[];
  lookUp: (city: string) => Promise<string>;
}

function clock(delayMs: number): Clock {
  const spans: Span[] = [];
  return {
    spans,
    lookUp: async (city) => {
      const span = { city, start: performance.now(), end: 0 };
      spans.push(span);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
      span.end = performance.now();
      return `20 degrees in ${city}`;
    },
  };
}

function resultOf(id: string, name: string, spans: Span[]): SpeedResult {
  const first = Math.min(...spans.map(({ start }) => start));
  const shifted = spans.map(({ city, start, end }) => (
    { city, start: Math.round(start - first), end: Math.round(end - first) }
  ));
  return { id, name, spans: shifted, total: Math.max(...shifted.map(({ end }) => end)) };
}

export async function timeAdapter(client: AiConnect, adapter: Adapter, delayMs: number): Promise<SpeedResult> {
  const { spans, lookUp } = clock(delayMs);
  await adapter.ask({
    sdk: client.sdkOptions, turns: [{ role: 'user', text: QUESTION }], tools: [{ ...TOOL, run: lookUp }],
  });
  return resultOf(adapter.id, `${adapter.name} (${adapter.format})`, spans);
}

export const LOOPS = {
  published: { name: 'AI Connect 0.1.30', run: runConversation },
  changed: { name: 'AI Connect with the change', run: runChanged as typeof runConversation },
};

// AI Connect's own loop, the one behind its chat, with the lookups served by a real MCP server.
export async function timeLoop(client: AiConnect, loop: keyof typeof LOOPS, delayMs: number): Promise<SpeedResult> {
  const { spans, lookUp } = clock(delayMs);
  const state = await client.settledState();
  if (state.status !== 'connected') {
    throw new Error('Connect an AI account first');
  }
  const fetch = shopFetch([{ ...TOOL, readOnly: true, run: lookUp }]);
  await LOOPS[loop].run({
    session: state.session,
    messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: QUESTION }],
    tools: new McpToolSource(SHOP_URL, 'bench', { fetch, announce: false }),
  });
  return resultOf(loop, LOOPS[loop].name, spans);
}
