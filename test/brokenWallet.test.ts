// The checks have to fail when something is lost on the way, or a full table of passes means nothing. Each test here
// breaks one thing in the wallet and expects the check about it to notice, for every SDK.

import type { WalletChatParams } from '@tensorpass/aiconnect';
import { expect, test } from 'vitest';
import { ADAPTERS } from '../src/bench/adapters/index.ts';
import { CHECKS, runCheck } from '../src/bench/checks.ts';
import { scriptedModel } from '../src/bench/scriptedModel.ts';
import { clientOn, scriptedWallet } from '../src/bench/scriptedWallet.ts';

const BREAKS: [string, string, (request: WalletChatParams) => ReturnType<typeof scriptedModel>][] = [
  ['the earlier turns are lost', 'history', (request) => (
    scriptedModel({ ...request, messages: request.messages.slice(-1) }))],
  ['the second tool call is lost', 'tools', (request) => {
    const answer = scriptedModel(request);
    return { ...answer, toolCalls: answer.toolCalls?.slice(0, 1) };
  }],
  ['the tool results are lost', 'tool', (request) => {
    const answer = scriptedModel(request);
    return answer.toolCalls ? answer : { text: 'I could not find it out.' };
  }],
  ['the JSON is cut', 'json', () => ({ text: '{"city":"Par' })],
];

for (const [what, id, model] of BREAKS) {
  test.each(ADAPTERS)(`${what}: $name over $format fails "${id}"`, async (adapter) => {
    const { sdkOptions } = clientOn(scriptedWallet(model).wallet);
    const check = CHECKS.find((each) => each.id === id)!;
    expect((await runCheck(check, { adapter, sdk: sdkOptions })).passed).toBe(false);
  });
}
