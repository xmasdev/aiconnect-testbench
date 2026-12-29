import OpenAI from 'openai';
import { inputSchema, PLACE_SCHEMA, runTool, SYSTEM } from '../adapter.ts';
import type { Adapter, Answer, BenchTool, Question } from '../adapter.ts';

const clientOf = ({ sdk }: Question) => new OpenAI({ ...sdk, maxRetries: 0 });
const format = { name: 'place', schema: PLACE_SCHEMA, strict: true };

// `runTools` is the SDK's own loop: it runs the functions and asks again until the model answers.
async function askChat(question: Question): Promise<Answer> {
  const messages: OpenAI.ChatCompletionMessageParam[] = [
    { role: 'system', content: SYSTEM },
    ...question.turns.map(({ role, text }) => ({ role, content: text })),
  ];
  const { chat } = clientOf(question);
  const options = { signal: question.signal };
  if (question.tools) {
    const tools = question.tools.map((tool) => ({
      type: 'function' as const,
      function: {
        name: tool.name, description: tool.description, parameters: inputSchema(tool),
        parse: JSON.parse, function: (args: object) => runTool(tool, args),
      },
    }));
    const runner = chat.completions.runTools({ model: 'gpt-5.5', messages, tools, stream: true }, options);
    runner.on('content', (piece) => question.onText?.(piece));
    return { text: await runner.finalContent() ?? '' };
  }
  const stream = chat.completions.stream({
    model: 'gpt-5.5', messages,
    ...(question.json && { response_format: { type: 'json_schema' as const, json_schema: format } }),
  }, options);
  stream.on('content', (piece) => question.onText?.(piece));
  const text = await stream.finalContent() ?? '';
  return { text, json: question.json ? JSON.parse(text) : undefined };
}

// The Responses API has no loop of its own, so this is the one OpenAI's guide shows.
async function askResponses(question: Question): Promise<Answer> {
  const { responses } = clientOf(question);
  const input: OpenAI.Responses.ResponseInputItem[] = question.turns.map(({ role, text }) => ({ role, content: text }));
  const find = (name: string) => question.tools!.find((tool) => tool.name === name) as BenchTool;
  for (;;) {
    const stream = responses.stream({
      model: 'gpt-5.5', instructions: SYSTEM, input, store: false,
      tools: question.tools?.map((tool) => ({
        type: 'function' as const, name: tool.name, description: tool.description, parameters: inputSchema(tool),
        strict: true,
      })),
      ...(question.json && { text: { format: { type: 'json_schema' as const, ...format } } }),
    }, { signal: question.signal });
    stream.on('response.output_text.delta', ({ delta }) => question.onText?.(delta));
    const response = await stream.finalResponse();
    const calls = response.output.filter((item) => item.type === 'function_call');
    if (calls.length === 0) {
      const text = response.output_text;
      return { text, json: question.json ? JSON.parse(text) : undefined };
    }
    const outputs = await Promise.all(calls.map(async (call) => ({
      type: 'function_call_output' as const, call_id: call.call_id,
      output: await runTool(find(call.name), JSON.parse(call.arguments)),
    })));
    input.push(...calls.map(({ call_id, name, arguments: args }) => (
      { type: 'function_call' as const, call_id, name, arguments: args })), ...outputs);
  }
}

export const openaiAdapters: Adapter[] = [
  { id: 'openai-chat', name: 'OpenAI SDK', format: 'Chat Completions', ownLoop: true, ask: askChat },
  { id: 'openai-responses', name: 'OpenAI SDK', format: 'Responses', ownLoop: false, ask: askResponses },
];
