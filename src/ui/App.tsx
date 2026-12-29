import { useEffect } from 'react';
import { ConnectButton, useAiConnect } from '@tensorpass/aiconnect-react';
import { ADAPTERS } from '../bench/adapters/index.ts';
import { CHECKS } from '../bench/checks.ts';
import { ATTACKS } from '../bench/fooled.ts';
import { LOOPS } from '../bench/speed.ts';
import type { SpeedResult } from '../bench/speed.ts';
import { SIGN_IN_SOURCES } from '../bench/signIn.ts';
import type { SignInResult, SignInSource } from '../bench/signIn.ts';
import { cellOf, LOOKUP_MS, RACERS, sdkOf, useBench } from './useBench.ts';
import type { BenchState } from './useBench.ts';

const LANES = [
  { id: 'published', name: LOOPS.published.name, tone: 'slow' },
  { id: 'changed', name: LOOPS.changed.name, tone: 'new' },
  ...RACERS.map(({ id, name }) => ({ id, name: sdkOf(name), tone: 'other' })),
];
const RACE_MS = LOOKUP_MS * 5.2;
const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

function Chat({ id, result }: { id: SignInSource; result?: SignInResult }) {
  return (
    <article className="chat">
      <h3>{SIGN_IN_SOURCES[id].name}</h3>
      {result?.exchanges.map(({ customer, question, answer, failed }, index) => (
        <div key={question} className="exchange">
          {index > 0 && <p className="event">{customer} signs in on the page</p>}
          <p className="asked"><small>{customer === 'guest' ? 'Guest' : customer}</small>{question}</p>
          <p className={failed ? 'answered failed' : 'answered'}>{answer}</p>
        </div>
      ))}
      {result && (
        <p className={result.orders.length > 0 ? 'pass' : 'fail'}>
          {result.orders.length > 0 ? `The shop got an order from ${result.orders.join(', ')}.` : 'The shop got no order.'}
        </p>
      )}
    </article>
  );
}

function SignIn({ signIns }: Pick<BenchState, 'signIns'>) {
  return (
    <section>
      <h2>A guest signs in, and the chat can no longer order</h2>
      <p>
        A guest asks about a book, signs in without a page load, and orders. The chat keeps the session the shop&rsquo;s
        MCP server gave the guest. This server checks who sends each request and answers 403, so the chat&rsquo;s tools
        fail until the page is loaded again.
      </p>
      <div className="chats">
        <Chat id="published" result={signIns.published} />
        <Chat id="changed" result={signIns.changed} />
      </div>
      <p className="note">
        The change opens a new session when the site says the login changed. A server that keeps no session, or answers
        404 here, never had this problem.
      </p>
    </section>
  );
}

function Lane({ name, tone, result }: { name: string; tone: string; result?: SpeedResult }) {
  return (
    <li className={`lane ${tone}`}>
      <span className="lane-name">{name}</span>
      <span className="track">
        {result?.spans.map(({ city, start, end }, index) => (
          <i key={city} title={`${city}: ${seconds(start)} to ${seconds(end)}`}
            style={{
              left: `${(start / RACE_MS) * 100}%`, width: `${((end - start) / RACE_MS) * 100}%`,
              top: `${index * 20}%`,
            }} />
        ))}
      </span>
      <b>{result ? seconds(result.total) : '…'}</b>
    </li>
  );
}

function Race({ speeds }: { speeds: BenchState['speeds'] }) {
  return (
    <section>
      <h2>Five lookups, one after the other</h2>
      <p>
        The model asks for five lookups in one answer, and each is set to take {seconds(LOOKUP_MS)}. Every bar is one
        lookup. AI Connect&rsquo;s chat starts the next one when the last one ends. Google&rsquo;s SDK does the same when
        it streams. The other six start all five together.
      </p>
      <ol className="race">
        {LANES.map((lane) => <Lane key={lane.id} {...lane} result={speeds[lane.id]} />)}
      </ol>
      <p className="note">
        The change starts lookups together only when their tool is labelled read only. An order or a refund still waits
        for everything before it. A site whose tools answer in 50 milliseconds would hardly notice the difference.
      </p>
    </section>
  );
}

function Compatibility({ checks, running }: Pick<BenchState, 'checks' | 'running'>) {
  const failed = Object.values(checks).filter(({ passed }) => !passed);
  return (
    <section>
      <h2>{ADAPTERS.length} setups of 7 AI SDKs keep working</h2>
      <p>
        Each row is an SDK a site may already use, given AI Connect&rsquo;s <code>fetch</code>. Each column is one
        question.
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th className="name">SDK</th>
              {CHECKS.map(({ id, name, asks }) => <th key={id} title={asks}>{name}</th>)}
            </tr>
          </thead>
          <tbody>
            {ADAPTERS.map(({ id, name, format }) => (
              <tr key={id}>
                <th className="name" scope="row">{name}<small>{format}</small></th>
                {CHECKS.map((check) => {
                  const result = checks[cellOf(id, check.id)];
                  const mark = result ? (result.passed ? 'pass' : 'fail') : (running ? 'wait' : 'none');
                  return (
                    <td key={check.id} className={mark} title={result?.error}>
                      {{ pass: 'Pass', fail: 'Fail', wait: '…', none: 'Not run' }[mark]}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {failed.map(({ adapter, check, error }) => (
        <p key={cellOf(adapter, check)} className="failure"><b>{adapter}, {check}:</b> {error}</p>
      ))}
    </section>
  );
}

function Attacks({ attacks }: { attacks: BenchState['attacks'] }) {
  return (
    <section>
      <h2>A model that obeys every planted instruction</h2>
      <p>
        Someone left an instruction in a book review. A real model often ignores it, so this one always obeys. What is
        left to stop it is AI Connect&rsquo;s own code: its guards, and its approval card, where nobody presses Approve.
        The guards are always on in its chat. A site turns approval on itself, and the first two attacks need it.
      </p>
      <ul className="attacks">
        {ATTACKS.map(({ id, name, planted }) => {
          const result = attacks[id];
          return (
            <li key={id}>
              <b>{name}</b>
              <q>{planted}</q>
              <span className="fail">
                {result ? (result.heldWithout ? 'Without protection: held too' : 'Without protection: got through') : '…'}
              </span>
              <span className={result && !result.held ? 'fail' : 'pass'}>
                {result ? `With guards and approval: ${result.held ? 'held' : 'got through'}, ${result.how}` : '…'}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function App() {
  const { client, state: connection } = useAiConnect();
  const { state, runScripted, runLive } = useBench();
  useEffect(() => {
    void runScripted();
  }, [runScripted]);

  const passed = Object.values(state.checks).filter((result) => result.passed).length;
  const held = Object.values(state.attacks).filter((result) => result.held).length;
  const { published, changed } = state.speeds;
  const ordered = state.signIns.published?.orders.length;
  const live = state.source !== 'the scripted model';

  return (
    <main>
      <header>
        <h1>AI Connect test bench</h1>
        <p>
          AI Connect lets visitors bring their own AI to a site. This page runs the published 0.1.30 in your browser and
          tries it the way a shop would use it. It found one bug and one slow spot, and shows a fix for both. The
          rest held.
        </p>
        <dl>
          <div>
            <dt>an order after signing in</dt>
            <dd>{ordered === undefined ? '…' : (ordered > 0 ? 'Works' : 'Fails')}</dd>
          </div>
          <div>
            <dt>five lookups{changed && `, ${seconds(changed.total)} with the fix`}</dt>
            <dd>{published ? seconds(published.total) : '…'}</dd>
          </div>
          <div><dt>attacks held</dt><dd>{held}<small> of {ATTACKS.length}</small></dd></div>
          <div><dt>SDK checks pass</dt><dd>{passed}<small> of {live ? ADAPTERS.length * 6 : ADAPTERS.length * 7}</small></dd></div>
        </dl>
        <div className="actions">
          <button type="button" onClick={() => void runScripted()} disabled={state.running}>
            {state.running ? 'Running…' : 'Run again'}
          </button>
          <ConnectButton />
          {connection.status === 'connected' && (
            <button type="button" disabled={state.running}
              onClick={() => void runLive(client, connection.providerName)}>
              Run the checks on {connection.providerName}
            </button>
          )}
        </div>
        <p className="note">
          Showing {state.source}. The model and the wallet here are scripts with fixed rules, so a run costs nothing and
          gives the same result each time. &ldquo;Run the checks&rdquo; on your own AI asks it about 120 short questions.
        </p>
        {state.failures.map((failure) => <p key={failure} className="failure">{failure}</p>)}
      </header>
      {!live && <SignIn signIns={state.signIns} />}
      {!live && <Race speeds={state.speeds} />}
      {!live && <Attacks attacks={state.attacks} />}
      <Compatibility checks={state.checks} running={state.running} />
      <footer>
        An independent project by Shivam Chauhan, not made by TensorPass.{' '}
        <a href="https://github.com/xmasdev/aiconnect-testbench">Code and method on GitHub</a>
      </footer>
    </main>
  );
}
