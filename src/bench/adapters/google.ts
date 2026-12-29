import { GoogleGenAI } from '@google/genai';
import type { CallableTool, Content } from '@google/genai';
import { inputSchema, PLACE_SCHEMA, runTool, SYSTEM } from '../adapter.ts';
import type { Adapter, Answer, BenchTool, Question } from '../adapter.ts';

// Google's SDK runs a `CallableTool` by itself and asks again with the results. When it streams, it calls `callTool`
// once for each call and waits for it, so its lookups run one by one although this function would run them together.
function callable(tools: BenchTool[]): CallableTool {
  return {
    tool: async () => ({
      functionDeclarations: tools.map((tool) => ({
        name: tool.name, description: tool.description, parametersJsonSchema: inputSchema(tool),
      })),
    }),
    callTool: (calls) => Promise.all(calls.map(async ({ id, name, args }) => {
      const tool = tools.find((each) => each.name === name) as BenchTool;
      return { functionResponse: { id, name, response: { output: await runTool(tool, args) } } };
    })),
  };
}

async function ask(question: Question): Promise<Answer> {
  const { apiKey, fetch } = question.sdk;
  const ai = new GoogleGenAI({ apiKey, httpOptions: { fetch } as object });
  const contents: Content[] = question.turns.map(({ role, text }) => (
    { role: role === 'user' ? 'user' : 'model', parts: [{ text }] }
  ));
  const stream = await ai.models.generateContentStream({
    model: 'gemini-3-pro', contents,
    config: {
      systemInstruction: SYSTEM,
      abortSignal: question.signal,
      ...(question.tools && { tools: [callable(question.tools)] }),
      ...(question.json && { responseMimeType: 'application/json', responseJsonSchema: PLACE_SCHEMA }),
    },
  });
  let text = '';
  for await (const chunk of stream) {
    if (chunk.text) {
      text += chunk.text;
      question.onText?.(chunk.text);
    }
  }
  return { text, json: question.json ? JSON.parse(text) : undefined };
}

export const googleAdapters: Adapter[] = [
  { id: 'google', name: 'Google Gen AI SDK', format: 'Gemini', ownLoop: true, ask },
];
