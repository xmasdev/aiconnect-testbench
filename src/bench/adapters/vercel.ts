import { createAnthropic } from '@ai-sdk/anthropic';
import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAI } from '@ai-sdk/openai';
import { jsonSchema, Output, stepCountIs, streamText, tool } from 'ai';
import type { LanguageModel } from 'ai';
import { inputSchema, PLACE_SCHEMA, runTool, SYSTEM } from '../adapter.ts';
import type { Adapter, Answer, Question } from '../adapter.ts';

async function ask(question: Question, model: LanguageModel): Promise<Answer> {
  let failure: unknown;
  const result = streamText({
    model,
    system: SYSTEM,
    messages: question.turns.map(({ role, text }) => ({ role, content: text })),
    maxRetries: 0,
    abortSignal: question.signal,
    stopWhen: stepCountIs(5),
    onError: ({ error }) => {
      failure = error;
    },
    ...(question.tools && {
      tools: Object.fromEntries(question.tools.map((each) => [each.name, tool({
        description: each.description, inputSchema: jsonSchema(inputSchema(each)),
        execute: (args) => runTool(each, args),
      })])),
    }),
    ...(question.json && { output: Output.object({ schema: jsonSchema(PLACE_SCHEMA as object) }) }),
  });
  for await (const piece of result.textStream) {
    question.onText?.(piece);
  }
  if (failure) {
    throw failure;
  }
  question.signal?.throwIfAborted();
  return { text: await result.text, json: question.json ? await result.output : undefined };
}

export const vercelAdapters: Adapter[] = [
  {
    id: 'vercel-openai', name: 'Vercel AI SDK, openai()', format: 'Responses', ownLoop: true,
    ask: (question) => ask(question, createOpenAI(question.sdk)('gpt-5.5')),
  },
  {
    id: 'vercel-anthropic', name: 'Vercel AI SDK, anthropic()', format: 'Anthropic Messages', ownLoop: true,
    ask: (question) => ask(question, createAnthropic(question.sdk)('claude-sonnet-5-6')),
  },
  {
    id: 'vercel-google', name: 'Vercel AI SDK, google()', format: 'Gemini', ownLoop: true,
    ask: (question) => ask(question, createGoogleGenerativeAI(question.sdk)('gemini-3-pro')),
  },
];
