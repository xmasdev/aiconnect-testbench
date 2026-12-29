import { expect, test } from 'vitest';
import { runSignIn } from '../src/bench/signIn.ts';

test('with AI Connect 0.1.30, a guest who signs in on the page can no longer order', async () => {
  const { exchanges, orders } = await runSignIn('published');
  expect(exchanges.map(({ failed }) => failed)).toEqual([false, true]);
  expect(exchanges[1].answer).toBe("This site's tools are not responding. Try again in a moment.");
  expect(orders).toEqual([]);
});

test('with the change, the order goes through under their own name', async () => {
  const { exchanges, orders } = await runSignIn('changed');
  expect(exchanges.map(({ answer }) => answer)).toEqual(['Yes, two copies are left.', 'Ordered Piranesi for Alice.']);
  expect(orders).toEqual(['Alice']);
});
