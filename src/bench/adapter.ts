// What the bench asks of every SDK. Each file in adapters/ writes this one function the way that SDK's own docs do,
// and changes only what AI Connect asks for: the key and the fetch.

import type { SdkOptions } from '@tensorpass/aiconnect';

export interface Turn {
  role: 'user' | 'assistant';
  text: string;
}

export interface BenchTool {
  name: string;
  description: string;
  // The one text argument the tool takes.
  argument: string;
  run: (value: string) => Promise<string>;
}

export interface Question {
  sdk: SdkOptions;
  turns: Turn[];
  tools?: BenchTool[];
  // Asks for `{ city, country }` as JSON held to a schema.
  json?: boolean;
  signal?: AbortSignal;
  onText?: (piece: string) => void;
}

export interface Answer {
  text: string;
  json?: unknown;
}

export interface Adapter {
  id: string;
  name: string;
  // The format its requests travel in, one of the four AI Connect reads.
  format: 'Chat Completions' | 'Responses' | 'Anthropic Messages' | 'Gemini';
  // True when the SDK runs the tools itself. The race times only these, since the bench wrote the loop of the other one.
  ownLoop: boolean;
  ask: (question: Question) => Promise<Answer>;
}

export const SYSTEM = 'You are a helpful assistant. Use the tools when a question needs them. Answer in one sentence.';

export const PLACE_SCHEMA = {
  type: 'object',
  properties: { city: { type: 'string' }, country: { type: 'string' } },
  required: ['city', 'country'],
  additionalProperties: false,
};

export const inputSchema = ({ argument }: BenchTool) => ({
  type: 'object' as const,
  properties: { [argument]: { type: 'string' as const } },
  required: [argument],
  additionalProperties: false,
});

export const runTool = (tool: BenchTool, args: unknown) => (
  tool.run(String((args as Record<string, unknown>)[tool.argument]))
);
