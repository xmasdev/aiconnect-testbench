import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WalletRequestError } from '@tensorpass/aiconnect';
import type { AiConnect, ConnectionState, ProviderSession } from '@tensorpass/aiconnect';
import { bookSession, cells, connect, runCleanups, useAiChat } from './chatHook.testing.ts';

// Renders the hook again and runs its effects, as React does.
function useRendered() {
  runCleanups();
  cells.cursor = 0;
  cells.effects = [];
  const chat = useAiChat({ system: 'You are the shop.' });
  cells.cleanups.push(...cells.effects.map((effect) => effect()).filter((end) => typeof end === 'function') as (() => void)[]);
  return chat;
}

test('a question asked as the OpenRouter key expires stays on screen with the reason', async () => {
  const listeners = new Set<(next: ConnectionState) => void>();
  connect(bookSession().session);
  const { client } = cells.context as { client: AiConnect & { state: ConnectionState } };
  // OpenRouter answers 401: the page forgets the key, which changes the state, and then the request fails. This is
  // the order of `answered` in openAiCompatibleSession.ts.
  const session: ProviderSession = { providerId: 'openrouter', model: 'm', chat: async () => {
    client.state = { status: 'noWallet' };
    listeners.forEach((listener) => listener(client.state));
    throw new WalletRequestError('OpenRouter: API key expired', 401, undefined, 'account_signed_out');
  } };
  Object.assign(client, {
    state: { status: 'connected', providerName: 'OpenRouter', model: 'm', session, account: 'openrouter', signInId: 's' },
    settledState: async () => client.state,
    subscribe: (listener: (next: ConnectionState) => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  });
  useRendered();
  await useRendered().send('Is SKU 4411 in stock?');
  const { turns, error } = useRendered();
  console.log({ questions: turns.map(({ question }) => question), error });
  assert.deepEqual(turns.map(({ question }) => question), ['Is SKU 4411 in stock?']);
  assert.match(String(error), /OpenRouter signed you out/);
});
