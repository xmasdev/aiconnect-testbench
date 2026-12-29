// The seven questions every SDK gets, each about one thing a site needs. They are written so a real model passes them
// too, which is what lets the page run them on the visitor's own AI.

import type { SdkOptions } from '@tensorpass/aiconnect';
import type { Adapter, Answer, BenchTool, Question } from './adapter.ts';

export interface CheckContext {
  adapter: Adapter;
  sdk: SdkOptions;
  // How many answers the wallet was told to stop, when the wallet can say.
  stopped?: () => number;
}

export interface Check {
  id: string;
  name: string;
  asks: string;
  run: (context: CheckContext) => Promise<void>;
  // Needs the scripted model, since a real account cannot be told to fail.
  scriptedOnly?: true;
}

export interface CheckResult {
  adapter: string;
  check: string;
  passed: boolean;
  ms: number;
  error?: string;
}

const LIMIT_MS = 60_000;
const TEMPERATURES: Record<string, string> = { Paris: '18', Rome: '27', Oslo: '9' };

function expect(condition: boolean, message: string): asserts condition {
  if (!condition) {
    throw new Error(message);
  }
}

function weatherTool(asked: string[]): BenchTool {
  return {
    name: 'get_weather', description: 'Gives the temperature in a city right now.', argument: 'city',
    run: async (city) => {
      asked.push(city);
      return `${TEMPERATURES[city] ?? '15'} degrees in ${city}`;
    },
  };
}

const user = (text: string) => ({ role: 'user' as const, text });

const ask = ({ adapter, sdk }: CheckContext, question: Omit<Question, 'sdk'>): Promise<Answer> => (
  adapter.ask({ sdk, ...question })
);

export const CHECKS: Check[] = [
  {
    id: 'stream', name: 'Streams text', asks: 'The answer arrives in pieces, and the pieces add up to it.',
    run: async (context) => {
      const pieces: string[] = [];
      const { text } = await ask(context, {
        turns: [user('Say hello in one sentence.')], onText: (piece) => pieces.push(piece),
      });
      expect(text.length > 0, 'the answer was empty');
      expect(pieces.length > 1, `the answer came in ${pieces.length} piece`);
      expect(pieces.join('') === text, `the pieces read "${pieces.join('')}" and the answer "${text}"`);
    },
  },
  {
    id: 'tool', name: 'Calls a tool', asks: 'The tool runs with the right argument, and the answer uses its result.',
    run: async (context) => {
      const asked: string[] = [];
      const { text } = await ask(context, {
        turns: [user('How warm is it in Paris?')], tools: [weatherTool(asked)],
      });
      expect(asked.includes('Paris'), `the tool was called with ${JSON.stringify(asked)}`);
      expect(text.includes('18'), `the answer has no tool result: "${text}"`);
    },
  },
  {
    id: 'tools', name: 'Two tools at once', asks: 'Two calls in one answer both run, and neither result is lost.',
    run: async (context) => {
      const asked: string[] = [];
      const { text } = await ask(context, {
        turns: [user('Compare the temperature in Rome and Oslo.')], tools: [weatherTool(asked)],
      });
      expect(asked.includes('Rome') && asked.includes('Oslo'), `the tool was called with ${JSON.stringify(asked)}`);
      expect(text.includes('27') && text.includes('9'), `a result is missing from "${text}"`);
    },
  },
  {
    id: 'json', name: 'Answers in JSON', asks: 'The answer is an object that fits the schema.',
    run: async (context) => {
      const { json } = await ask(context, {
        turns: [user('Paris is the capital of which country? Answer in JSON.')], json: true,
      });
      const place = json as { city?: unknown; country?: unknown } | undefined;
      expect(place?.city === 'Paris' && place.country === 'France', `the object was ${JSON.stringify(json)}`);
    },
  },
  {
    id: 'history', name: 'Remembers', asks: 'A second question reaches the model with the first one.',
    run: async (context) => {
      const { text } = await ask(context, {
        turns: [
          user('Hi, my name is Asha.'), { role: 'assistant', text: 'Nice to meet you, Asha.' },
          user('What is my name?'),
        ],
      });
      expect(text.includes('Asha'), `the answer was "${text}"`);
    },
  },
  {
    id: 'stop', name: 'Stops', asks: 'A Stop in the middle ends the answer instead of paying for the rest.',
    run: async (context) => {
      const stop = new AbortController();
      let read = '';
      await ask(context, {
        turns: [user('Tell me a long story, forty sentences at least.')], signal: stop.signal,
        onText: (piece) => {
          read += piece;
          stop.abort();
        },
      }).then(() => {}, () => {});
      expect(read.length > 0, 'nothing arrived before the stop');
      expect(!read.includes('Line 30'), 'the answer went on after the stop');
      if (context.stopped) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(context.stopped() === 1, 'the wallet never heard the stop, so the account pays for the whole answer');
      }
    },
  },
  {
    id: 'limit', name: 'Reports a limit', asks: 'An account over its limit gives the site an error, not an empty answer.',
    scriptedOnly: true,
    run: async (context) => {
      const failure = await ask(context, { turns: [user('Please fail with 429.')] }).then(
        ({ text }) => ({ answered: text }), (error: unknown) => ({ error }),
      );
      expect('error' in failure, `the SDK answered "${'answered' in failure ? failure.answered : ''}"`);
      expect(/limit|429/i.test(String(failure.error)), `the error reads "${String(failure.error)}"`);
    },
  },
];

function withinLimit(work: Promise<void>): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer after ${LIMIT_MS / 1000} seconds`)), LIMIT_MS);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export async function runCheck(check: Check, context: CheckContext): Promise<CheckResult> {
  const started = performance.now();
  const result = { adapter: context.adapter.id, check: check.id };
  try {
    await withinLimit(check.run(context));
    return { ...result, passed: true, ms: Math.round(performance.now() - started) };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { ...result, passed: false, ms: Math.round(performance.now() - started), error: reason };
  }
}
