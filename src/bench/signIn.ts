// A visitor who chats as a guest, signs in on the page and then orders. No page loads in between, as in most React
// shops. The shop's MCP server makes a session for the person who opened it and refuses it to anyone else, which the
// MCP specification asks for. The page tells AI Connect that the login changed, as AI Connect's README asks.

import { McpToolSource, runConversation } from '@tensorpass/aiconnect';
import type { ChatMessage, WalletChatParams } from '@tensorpass/aiconnect';
import { builtInFailureMessages, failureText } from '@tensorpass/aiconnect-react';
import { McpToolSource as ChangedSource } from 'aiconnect-changed';
import { textOf, toolCall } from './scriptedModel.ts';
import type { ModelAnswer } from './scriptedModel.ts';
import { clientOn, scriptedWallet } from './scriptedWallet.ts';
import { sessionShopFetch, SHOP_URL } from './shopServer.ts';

export const SIGN_IN_SOURCES = {
  published: { name: 'AI Connect 0.1.30', Source: McpToolSource },
  changed: { name: 'AI Connect with the change', Source: ChangedSource as unknown as typeof McpToolSource },
};
export type SignInSource = keyof typeof SIGN_IN_SOURCES;

export interface Exchange {
  customer: string;
  question: string;
  answer: string;
  failed: boolean;
}

export interface SignInResult {
  id: SignInSource;
  exchanges: Exchange[];
  // Who the shop placed an order for.
  orders: string[];
}

const TOOLS: Record<string, string> = { 'Is Piranesi in stock?': 'check_stock', 'Order one for me.': 'place_order' };

// Calls the tool the last question needs, then repeats what the tool said.
function shopModel({ messages }: WalletChatParams): ModelAnswer {
  const last = messages.at(-1)!;
  return last.role === 'tool'
    ? { text: textOf(last) }
    : { text: '', toolCalls: [toolCall(TOOLS[textOf(last)], { title: 'Piranesi' })] };
}

export async function runSignIn(id: SignInSource): Promise<SignInResult> {
  const state = await clientOn(scriptedWallet(shopModel).wallet).settledState();
  if (state.status !== 'connected') {
    throw new Error('The scripted wallet did not connect');
  }
  const { session, providerName } = state;
  let customer = 'guest';
  const orders: string[] = [];
  const fetch = sessionShopFetch(() => customer, (name) => [
    { name: 'check_stock', description: 'Copies of a book left', argument: 'title', readOnly: true,
      run: () => 'Yes, two copies are left.' },
    { name: 'place_order', description: 'Order a book', argument: 'title', readOnly: false,
      run: (title) => {
        orders.push(name);
        return `Ordered ${title} for ${name}.`;
      } },
  ]);
  const tools = new SIGN_IN_SOURCES[id].Source(SHOP_URL, 'bench', { fetch, announce: false });
  const messages: ChatMessage[] = [{ role: 'system', content: 'You are the assistant of a bookshop.' }];

  async function ask(question: string): Promise<Exchange> {
    messages.push({ role: 'user', content: question });
    try {
      const added = await runConversation({ session, messages, tools });
      messages.push(...added);
      return { customer, question, answer: textOf(added.at(-1)!), failed: false };
    } catch (error) {
      const failure = { account: providerName, host: 'extension' as const, messages: builtInFailureMessages.en };
      return { customer, question, answer: failureText(error, failure), failed: true };
    }
  }

  const exchanges = [await ask('Is Piranesi in stock?')];
  customer = 'Alice';
  tools.authorizationChanged();
  exchanges.push(await ask('Order one for me.'));
  return { id, exchanges, orders };
}
