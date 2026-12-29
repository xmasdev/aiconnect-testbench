// A small model with fixed rules, so every run gives the same answer and costs nothing. It only knows what reaches
// it: if an SDK or AI Connect drops a message, a tool or a schema on the way, the answer comes out wrong and the
// check fails. That is the point of it.

import type { ChatMessage, ToolCall, WalletChatParams } from '@tensorpass/aiconnect';

export interface ModelAnswer {
  text: string;
  toolCalls?: ToolCall[];
}

let callNumber = 0;

export function toolCall(name: string, args: Record<string, unknown>): ToolCall {
  callNumber += 1;
  return { id: `call_${callNumber}`, name, arguments: args };
}

export function textOf(message: ChatMessage): string {
  if (typeof message.content === 'string') {
    return message.content;
  }
  return message.content.map((part) => (part.type === 'text' ? part.text : '')).join('\n');
}

const CITIES = ['Paris', 'Rome', 'Oslo', 'Delhi', 'Lima'];
export const LONG_ANSWER = Array.from({ length: 40 }, (_, index) => `Line ${index + 1} of the story.`).join(' ');

const citiesIn = (text: string) => CITIES.filter((city) => text.includes(city));

// Looks at the last question and answers it by the first rule that fits.
export function scriptedModel({ messages, tools, options }: WalletChatParams): ModelAnswer {
  const lastQuestion = messages.findLastIndex((message) => message.role === 'user');
  const question = textOf(messages[lastQuestion]);
  const results = messages.slice(lastQuestion + 1).filter((message) => message.role === 'tool');
  const weather = tools?.find((tool) => tool.name === 'get_weather');

  if (results.length > 0) {
    return { text: `Here it is: ${results.map(textOf).join('; ')}.` };
  }
  if (weather && citiesIn(question).length > 0) {
    return { text: '', toolCalls: citiesIn(question).map((city) => toolCall(weather.name, { city })) };
  }
  if (options?.responseFormat?.schema || question.includes('JSON')) {
    return jsonAnswer(question, tools);
  }
  if (question.includes('my name')) {
    const earlier = messages.slice(0, lastQuestion).map(textOf).join('\n');
    const name = /my name is (\w+)/i.exec(earlier)?.[1];
    return { text: name ? `Your name is ${name}.` : 'You have not told me your name.' };
  }
  return { text: question.includes('long story') ? LONG_ANSWER : 'Hello from the model.' };
}

// Some SDKs ask for JSON with a response format, and others with a tool the model has to call. Both get the same data.
function jsonAnswer(question: string, tools: WalletChatParams['tools']): ModelAnswer {
  const data = { city: citiesIn(question)[0] ?? 'unknown', country: 'France' };
  const answerTool = tools?.find((tool) => tool.name !== 'get_weather');
  return answerTool ? { text: '', toolCalls: [toolCall(answerTool.name, data)] } : { text: JSON.stringify(data) };
}
