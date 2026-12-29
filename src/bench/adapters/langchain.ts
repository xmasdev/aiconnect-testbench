import { ChatAnthropic } from '@langchain/anthropic';
import { tool } from '@langchain/core/tools';
import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import { createAgent } from 'langchain';
import { inputSchema, PLACE_SCHEMA, runTool, SYSTEM } from '../adapter.ts';
import type { Adapter, Answer, Question } from '../adapter.ts';

async function ask(question: Question, model: BaseChatModel): Promise<Answer> {
  const messages = question.turns.map(({ role, text }) => ({ role, content: text }));
  if (question.json) {
    const json = await model.withStructuredOutput(PLACE_SCHEMA).invoke(messages as never, { signal: question.signal });
    return { text: JSON.stringify(json), json };
  }
  // `createAgent` runs on LangGraph, which starts a task for each call of one answer, all at once.
  const agent = createAgent({
    model, systemPrompt: SYSTEM,
    tools: (question.tools ?? []).map((each) => tool((args) => runTool(each, args), {
      name: each.name, description: each.description, schema: inputSchema(each),
    })),
  });
  let text = '';
  const stream = await agent.stream({ messages } as never, { streamMode: 'messages', signal: question.signal });
  for await (const [message] of stream) {
    if (message.getType() === 'ai' && message.text) {
      text += message.text;
      question.onText?.(message.text);
    }
  }
  question.signal?.throwIfAborted();
  return { text };
}

const openai = (question: Question, useResponsesApi: boolean) => new ChatOpenAI({
  model: 'gpt-5.5', apiKey: question.sdk.apiKey, maxRetries: 0, useResponsesApi,
  configuration: { fetch: question.sdk.fetch, dangerouslyAllowBrowser: true },
});

export const langchainAdapters: Adapter[] = [
  {
    id: 'langchain-openai-chat', name: 'LangChain, ChatOpenAI', format: 'Chat Completions', ownLoop: true,
    ask: (question) => ask(question, openai(question, false)),
  },
  {
    id: 'langchain-openai-responses', name: 'LangChain, ChatOpenAI', format: 'Responses', ownLoop: true,
    ask: (question) => ask(question, openai(question, true)),
  },
  {
    id: 'langchain-anthropic', name: 'LangChain, ChatAnthropic', format: 'Anthropic Messages', ownLoop: true,
    ask: (question) => ask(question, new ChatAnthropic({
      model: 'claude-sonnet-5-6', apiKey: question.sdk.apiKey, maxRetries: 0,
      clientOptions: { fetch: question.sdk.fetch, dangerouslyAllowBrowser: true },
    })),
  },
];
