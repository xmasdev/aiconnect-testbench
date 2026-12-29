import { chat, toolDefinition } from '@tanstack/ai';
import { createAnthropicChat } from '@tanstack/ai-anthropic';
import { createOpenaiChat, createOpenaiChatCompletions } from '@tanstack/ai-openai';
import { inputSchema, PLACE_SCHEMA, runTool, SYSTEM } from '../adapter.ts';
import type { Adapter, Answer, Question } from '../adapter.ts';

type ChatOptions = Parameters<typeof chat>[0];

async function ask(question: Question, adapter: unknown): Promise<Answer> {
  const abortController = new AbortController();
  question.signal?.addEventListener('abort', () => abortController.abort(question.signal!.reason), { once: true });
  const options = {
    adapter, systemPrompts: [SYSTEM], abortController, threadId: 'bench',
    messages: question.turns.map(({ role, text }) => ({ role, content: text })),
    tools: (question.tools ?? []).map((each) => toolDefinition({
      name: each.name, description: each.description, inputSchema: inputSchema(each) as never,
    }).server((args: unknown) => runTool(each, args))),
  };
  if (question.json) {
    const json = await (chat({ ...options, outputSchema: PLACE_SCHEMA, stream: false } as unknown as ChatOptions) as
      Promise<unknown>);
    return { text: JSON.stringify(json), json };
  }
  let text = '';
  for await (const chunk of chat({ ...options, stream: true } as unknown as ChatOptions) as
    AsyncIterable<{ type: string; delta?: string; message?: string }>) {
    if (chunk.type === 'TEXT_MESSAGE_CONTENT' && chunk.delta) {
      text += chunk.delta;
      question.onText?.(chunk.delta);
    }
    if (chunk.type === 'RUN_ERROR') {
      throw new Error(chunk.message);
    }
  }
  question.signal?.throwIfAborted();
  return { text };
}

export const tanstackAdapters: Adapter[] = [
  {
    id: 'tanstack-openai-chat', name: 'TanStack AI, openaiChatCompletions', format: 'Chat Completions', ownLoop: true,
    ask: (question) => ask(question, createOpenaiChatCompletions('gpt-5.5', question.sdk.apiKey, question.sdk)),
  },
  {
    id: 'tanstack-openai-responses', name: 'TanStack AI, openaiText', format: 'Responses', ownLoop: true,
    ask: (question) => ask(question, createOpenaiChat('gpt-5.5', question.sdk.apiKey, question.sdk)),
  },
  {
    id: 'tanstack-anthropic', name: 'TanStack AI, anthropicText', format: 'Anthropic Messages', ownLoop: true,
    ask: (question) => ask(question, createAnthropicChat('claude-sonnet-5-6' as never, question.sdk.apiKey, question.sdk)),
  },
];
