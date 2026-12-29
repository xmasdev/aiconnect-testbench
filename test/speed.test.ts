import { expect, test } from 'vitest';
import { ADAPTERS } from '../src/bench/adapters/index.ts';
import { clientOn, scriptedWallet } from '../src/bench/scriptedWallet.ts';
import { SPEED_CITIES, timeAdapter, timeLoop } from '../src/bench/speed.ts';
import type { SpeedResult } from '../src/bench/speed.ts';

const DELAY_MS = 60;
const client = () => clientOn(scriptedWallet().wallet);

// The most lookups that ran at one moment. A count holds on a slow machine, where a time would not.
function mostAtOnce({ spans }: SpeedResult): number {
  return Math.max(...spans.map(({ start }) => (
    spans.filter((other) => other.start <= start && other.end > start).length
  )));
}

test('AI Connect 0.1.30 runs the lookups of its own loop one at a time', async () => {
  const result = await timeLoop(client(), 'published', DELAY_MS);
  expect(result.spans.map(({ city }) => city)).toEqual(SPEED_CITIES);
  expect(mostAtOnce(result)).toBe(1);
});

test('AI Connect with the change runs them together', async () => {
  expect(mostAtOnce(await timeLoop(client(), 'changed', DELAY_MS))).toBe(5);
});

test.each(ADAPTERS.filter(({ ownLoop, id }) => ownLoop && id !== 'google'))(
  '$name over $format runs all five together', async (adapter) => {
    expect(mostAtOnce(await timeAdapter(client(), adapter, DELAY_MS))).toBe(5);
  });

test('the Google Gen AI SDK runs them one at a time when it streams', async () => {
  const google = ADAPTERS.find(({ id }) => id === 'google')!;
  expect(mostAtOnce(await timeAdapter(client(), google, DELAY_MS))).toBe(1);
});
