import { Agent, assistant, OpenAIProvider, Runner, setTracingDisabled, tool, user } from '@openai/agents';
import OpenAI from 'openai';
import { z } from 'zod';
import { runTool, SYSTEM } from '../adapter.ts';
import type { Adapter, Answer, Question } from '../adapter.ts';

// Tracing posts to OpenAI with the key it is given. The key here is AI Connect's placeholder, so it stays off.
setTracingDisabled(true);

// In a browser this SDK keeps one current trace for the whole page, so two runs at once end with "No existing trace
// found". The bench asks it one question at a time.
let last: Promise<unknown> = Promise.resolve();

function ask(question: Question, useResponses: boolean): Promise<Answer> {
  const answer = last.then(() => runAgent(question, useResponses));
  last = answer.catch(() => {});
  return answer;
}

async function runAgent(question: Question, useResponses: boolean): Promise<Answer> {
  const openAIClient = new OpenAI({ ...question.sdk, maxRetries: 0 });
  const runner = new Runner({ modelProvider: new OpenAIProvider({ openAIClient, useResponses }) });
  const agent = new Agent({
    name: 'Bench', instructions: SYSTEM, model: 'gpt-5.5',
    tools: (question.tools ?? []).map((each) => tool({
      name: each.name, description: each.description, parameters: z.object({ [each.argument]: z.string() }),
      execute: (args) => runTool(each, args),
    })),
    ...(question.json && { outputType: z.object({ city: z.string(), country: z.string() }) as never }),
  });
  const input = question.turns.map(({ role, text }) => (role === 'user' ? user(text) : assistant(text)));
  const result = await runner.run(agent, input, { stream: true, signal: question.signal });
  for await (const piece of result.toTextStream()) {
    question.onText?.(piece);
  }
  await result.completed;
  question.signal?.throwIfAborted();
  const output: unknown = result.finalOutput;
  return question.json ? { text: JSON.stringify(output), json: output } : { text: String(output) };
}

export const openaiAgentsAdapters: Adapter[] = [
  {
    id: 'agents-chat', name: 'OpenAI Agents SDK', format: 'Chat Completions', ownLoop: true,
    ask: (question) => ask(question, false),
  },
  {
    id: 'agents-responses', name: 'OpenAI Agents SDK', format: 'Responses', ownLoop: true,
    ask: (question) => ask(question, true),
  },
];
