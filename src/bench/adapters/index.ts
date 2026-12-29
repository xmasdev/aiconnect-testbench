import type { Adapter } from '../adapter.ts';
import { anthropicAdapters } from './anthropic.ts';
import { googleAdapters } from './google.ts';
import { langchainAdapters } from './langchain.ts';
import { openaiAdapters } from './openai.ts';
import { openaiAgentsAdapters } from './openaiAgents.ts';
import { tanstackAdapters } from './tanstack.ts';
import { vercelAdapters } from './vercel.ts';

export const ADAPTERS: Adapter[] = [
  ...openaiAdapters, ...anthropicAdapters, ...googleAdapters, ...vercelAdapters, ...langchainAdapters,
  ...openaiAgentsAdapters, ...tanstackAdapters,
];
