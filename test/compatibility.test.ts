// Every SDK against every check, on the published AI Connect and the scripted model. The same code runs in the page.

import { describe, expect, test } from 'vitest';
import { ADAPTERS } from '../src/bench/adapters/index.ts';
import { CHECKS, runCheck } from '../src/bench/checks.ts';
import { clientOn, scriptedWallet } from '../src/bench/scriptedWallet.ts';

describe.each(ADAPTERS)('$name over $format', (adapter) => {
  test.each(CHECKS)('$name', async (check) => {
    const { wallet, log } = scriptedWallet();
    const { sdkOptions } = clientOn(wallet);
    const result = await runCheck(check, { adapter, sdk: sdkOptions, stopped: () => log.stopped });
    expect(result.error).toBeUndefined();
  });
});
