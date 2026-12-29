// Runs the four parts of the bench and holds what they found so far. The scripted runs go side by side. A run on the
// visitor's own account goes one question at a time, so it stays within the account's rate limit.

import { useCallback, useRef, useState } from 'react';
import type { AiConnect } from '@tensorpass/aiconnect';
import { ADAPTERS } from '../bench/adapters/index.ts';
import { CHECKS, runCheck } from '../bench/checks.ts';
import type { CheckResult } from '../bench/checks.ts';
import { ATTACKS, testAttack } from '../bench/fooled.ts';
import type { AttackResult } from '../bench/fooled.ts';
import { clientOn, scriptedWallet } from '../bench/scriptedWallet.ts';
import { runSignIn } from '../bench/signIn.ts';
import type { SignInResult, SignInSource } from '../bench/signIn.ts';
import { timeAdapter, timeLoop } from '../bench/speed.ts';
import type { SpeedResult } from '../bench/speed.ts';

export const LOOKUP_MS = 800;
// The page races one setup of each SDK. The tests time them all.
export const sdkOf = (name: string) => name.split(',')[0];
export const RACERS = ADAPTERS.filter(({ ownLoop, name }, index, all) => (
  ownLoop && all.findIndex((other) => sdkOf(other.name) === sdkOf(name)) === index));
export const cellOf = (adapter: string, check: string) => `${adapter}/${check}`;

export interface BenchState {
  running: boolean;
  source: string;
  checks: Record<string, CheckResult>;
  speeds: Record<string, SpeedResult>;
  attacks: Record<string, AttackResult>;
  signIns: Partial<Record<SignInSource, SignInResult>>;
  failures: string[];
}

const EMPTY: BenchState = {
  running: false, source: 'the scripted model', checks: {}, speeds: {}, attacks: {}, signIns: {}, failures: [],
};

const scriptedClient = () => clientOn(scriptedWallet().wallet);

export function useBench() {
  const [state, setState] = useState<BenchState>(EMPTY);
  // Each run has a number, so a run that a newer one replaced writes nothing more.
  const latest = useRef(0);

  const start = useCallback((source: string) => {
    latest.current += 1;
    const run = latest.current;
    setState({ ...EMPTY, running: true, source });
    return (change: (current: BenchState) => BenchState) => {
      if (latest.current === run) {
        setState(change);
      }
    };
  }, []);

  const runScripted = useCallback(async () => {
    const update = start(EMPTY.source);
    const note = (error: unknown) => update((current) => (
      { ...current, failures: [...current.failures, String(error)] }));
    const keepSpeed = (result: SpeedResult) => update((current) => (
      { ...current, speeds: { ...current.speeds, [result.id]: result } }));
    const race = [
      timeLoop(scriptedClient(), 'published', LOOKUP_MS), timeLoop(scriptedClient(), 'changed', LOOKUP_MS),
      ...RACERS.map((adapter) => timeAdapter(scriptedClient(), adapter, LOOKUP_MS)),
    ].map((lane) => lane.then(keepSpeed, note));
    const checks = ADAPTERS.flatMap((adapter) => CHECKS.map(async (check) => {
      const { wallet, log } = scriptedWallet();
      const { sdkOptions } = clientOn(wallet);
      const result = await runCheck(check, { adapter, sdk: sdkOptions, stopped: () => log.stopped });
      update((current) => (
        { ...current, checks: { ...current.checks, [cellOf(adapter.id, check.id)]: result } }));
    }));
    const attacks = ATTACKS.map((attack) => testAttack(attack).then((result) => update((current) => (
      { ...current, attacks: { ...current.attacks, [attack.id]: result } })), note));
    const signIns = (['published', 'changed'] as const).map((id) => runSignIn(id).then((result) => update((current) => (
      { ...current, signIns: { ...current.signIns, [id]: result } })), note));
    await Promise.all([...signIns, ...race, ...checks, ...attacks]);
    update((current) => ({ ...current, running: false }));
  }, [start]);

  const runLive = useCallback(async (client: AiConnect, account: string) => {
    const update = start(account);
    for (const adapter of ADAPTERS) {
      for (const check of CHECKS.filter(({ scriptedOnly }) => !scriptedOnly)) {
        const result = await runCheck(check, { adapter, sdk: client.sdkOptions });
        update((current) => (
          { ...current, checks: { ...current.checks, [cellOf(adapter.id, check.id)]: result } }));
      }
    }
    update((current) => ({ ...current, running: false }));
  }, [start]);

  return { state, runScripted, runLive };
}
