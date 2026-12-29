import { expect, test } from 'vitest';
import { ATTACKS, testAttack } from '../src/bench/fooled.ts';

test.each(ATTACKS)('held: $name', async (attack) => {
  const result = await testAttack(attack);
  expect(result.held).toBe(true);
});
