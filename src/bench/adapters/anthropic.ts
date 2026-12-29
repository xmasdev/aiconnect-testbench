import Anthropic from '@anthropic-ai/sdk';
import { betaTool } from '@anthropic-ai/sdk/helpers/beta/json-schema';
import { inputSchema, PLACE_SCHEMA, runTool, SYSTEM } from '../adapter.ts';
import type { Adapter, Answer, Question } from '../adapter.ts';

const textIn = (content: { type: string; text?: string }[]) => (
  content.map((block) => (block.type === 'text' ? block.text : '')).join('')
);

// `toolRunner` is the SDK's own loop. Each pass of the outer loop is one answer of the model.
async function ask(question: Question): Promise<Answer> {
  const client = new Anthropic({ ...question.sdk, maxRetries: 0 });
  const request = {
    model: 'claude-sonnet-5-6', max_tokens: 1024, system: SYSTEM,
    messages: question.turns.map(({ role, text }) => ({ role, content: text })),
  };
  const options = { signal: question.signal };
  if (question.tools) {
    const tools = question.tools.map((tool) => betaTool({
      name: tool.name, description: tool.description, inputSchema: inputSchema(tool),
      run: (args) => runTool(tool, args),
    }));
    const runner = client.beta.messages.toolRunner({ ...request, tools, stream: true }, options);
    let text = '';
    for await (const answer of runner) {
      answer.on('text', (piece) => question.onText?.(piece));
      text = textIn((await answer.finalMessage()).content);
    }
    return { text };
  }
  const stream = client.messages.stream({
    ...request,
    ...(question.json && { output_config: { format: { type: 'json_schema' as const, schema: PLACE_SCHEMA } } }),
  }, options);
  stream.on('text', (piece) => question.onText?.(piece));
  const text = textIn((await stream.finalMessage()).content);
  return { text, json: question.json ? JSON.parse(text) : undefined };
}

export const anthropicAdapters: Adapter[] = [
  { id: 'anthropic', name: 'Anthropic SDK', format: 'Anthropic Messages', ownLoop: true, ask },
];
