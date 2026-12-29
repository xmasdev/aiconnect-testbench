// A stand in for the AI Wallet extension. AI Connect talks to a wallet through `window.aiwallet`, so giving it one
// here runs the whole published SDK, unchanged, with a model that costs nothing. Nothing in AI Connect is mocked.

import { AiConnect, WalletRequestError } from '@tensorpass/aiconnect';
import type { ChatEvent, WalletChatParams, WalletProvider } from '@tensorpass/aiconnect';
import { scriptedModel } from './scriptedModel.ts';
import type { ModelAnswer } from './scriptedModel.ts';

export const SCRIPTED_MODEL = 'scripted-model-1';
const USAGE = { inputTokens: 120, outputTokens: 30, cachedInputTokens: 0 };

export interface WalletLog {
  requests: WalletChatParams[];
  // How many answers the page stopped before they ended.
  stopped: number;
}

export interface ScriptedWallet {
  wallet: WalletProvider;
  log: WalletLog;
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Streams the text a few words at a time, as a provider does, and stops as soon as the page aborts.
async function stream(text: string, onEvent: (event: ChatEvent) => void, signal?: AbortSignal): Promise<void> {
  for (const piece of text.match(/\S+\s*/g) ?? []) {
    signal?.throwIfAborted();
    onEvent({ kind: 'text', delta: piece });
    await pause(1);
  }
}

export function scriptedWallet(
  model: (request: WalletChatParams) => ModelAnswer = scriptedModel,
): ScriptedWallet {
  const log: WalletLog = { requests: [], stopped: 0 };

  async function chat(request: WalletChatParams, onEvent: (event: ChatEvent) => void, signal?: AbortSignal) {
    log.requests.push(request);
    if (JSON.stringify(request.messages).includes('fail with 429')) {
      throw new WalletRequestError('The account reached its usage limit', 429);
    }
    const { text, toolCalls } = model(request);
    onEvent({ kind: 'start', providerName: 'Scripted', model: SCRIPTED_MODEL });
    try {
      await stream(text, onEvent, signal);
    } catch (error) {
      log.stopped += 1;
      throw error;
    }
    return {
      message: { role: 'assistant', content: text, ...(toolCalls && { toolCalls }) },
      finishReason: toolCalls ? 'toolCalls' : 'stop',
      model: SCRIPTED_MODEL,
      usage: USAGE,
    };
  }

  const wallet: WalletProvider = {
    isAIWallet: true,
    host: 'extension',
    request: async (method, params, onEvent = () => {}, signal) => {
      if (method === 'chat') {
        return chat(params as WalletChatParams, onEvent, signal);
      }
      return method === 'disconnect'
        ? { connected: false }
        : { connected: true, providerName: 'Scripted', model: SCRIPTED_MODEL };
    },
    onLink: () => () => {},
  };
  return { wallet, log };
}

// Builds an AiConnect client on the given wallet. The client reads `window.aiwallet` once, as it is made, so the
// visitor's own wallet goes back in its place right after.
export function clientOn(wallet: WalletProvider): AiConnect {
  const page = globalThis as { aiwallet?: WalletProvider };
  const own = page.aiwallet;
  page.aiwallet = wallet;
  try {
    return new AiConnect();
  } finally {
    if (own) {
      page.aiwallet = own;
    } else {
      delete page.aiwallet;
    }
  }
}
