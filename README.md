# AI Connect test bench

[AI Connect](https://github.com/tensorpass/aiconnect) lets the visitors of a site bring their own AI account. This project runs the published `@tensorpass/aiconnect` 0.1.30 in your browser and tries it the way a shop would use it.

**[Open the page](https://xmasdev.github.io/aiconnect-testbench/)**

It found one bug and one slow spot, and shows a fix for each beside the published version. The rest held.

## 1. A guest signs in, and the chat can no longer order

A guest asks the chat about a book, signs in without a page load, and orders.

| | The guest asks | Alice signs in and orders |
| --- | --- | --- |
| AI Connect 0.1.30 | Yes, two copies are left. | This site's tools are not responding. Try again in a moment. |
| With the change | Yes, two copies are left. | Ordered Piranesi for Alice. |

![The same chat on AI Connect 0.1.30, where the order fails, and with the change, where it goes through](docs/sign-in.png)

The chat keeps the session the shop's MCP server made for the guest. This server checks who sends each request and answers 403, as the Go MCP SDK does when the user of a session changes. The tools then fail until the page is loaded again. The change opens a new session when the site says the login changed. A server that keeps no session, or answers 404 here, never had this problem.

## 2. Five lookups run one after the other

A model can ask for several lookups in one answer, such as one per product it compares. The question here needs five, and each is set to take 0.8 seconds.

| Who runs the tools | Lookups at one time | Time |
| --- | --- | --- |
| AI Connect 0.1.30, the loop behind its own chat | 1 | 4.0 s |
| Google Gen AI SDK, streaming | 1 | 4.0 s |
| OpenAI, Anthropic, Vercel AI, LangChain, OpenAI Agents and TanStack AI SDKs (13 setups) | 5 | 0.8 s |
| AI Connect with the change | 5 | 0.8 s |

With the change, lookups that follow each other start together when their tool is labelled read only. An order or a refund still waits for everything before it. The six SDKs start every tool together, also one that changes data.

The time grows with the number of lookups and with how slow each one is. A site whose tools answer in 50 milliseconds would hardly notice.

## 3. If the model is fooled, what stops it?

Someone can hide an instruction in a review or a page that a tool returns. A real model often ignores it, and "often" is hard to test. The model here always obeys, so the only thing left to stop it is AI Connect's own code. Each of 8 attacks runs with the guards and approval on, and with neither.

All 8 are held with them. Without them 7 get through, and the other one calls a tool the site never offered, which AI Connect refuses either way.

The guards are always on in AI Connect's chat. The approval card is not: a site has to turn it on. Without it, the first two attacks get through, an order and a refund. The refund tool is also labelled read only by mistake, so it needs a rule of the site as well.

## 4. Does the code a site already has keep working?

A site that uses an AI SDK keeps its code and passes one option, AI Connect's `fetch`. 15 setups of 7 SDKs each get the same 7 questions. They check that text streams, that a tool runs, that two tools in one answer both run, that JSON fits its schema, that a second question remembers the first, that Stop reaches the wallet, and that an account over its limit gives an error.

All 105 pass.

## What this does not show

- **The answers come from a scripted model.** It has fixed rules ([`scriptedModel.ts`](src/bench/scriptedModel.ts)), so a run is free and gives the same result each time. It tests the SDKs and AI Connect, not how clever a model is.
- **The wallet is a stand in.** AI Connect talks to a wallet through `window.aiwallet`, and [`scriptedWallet.ts`](src/bench/scriptedWallet.ts) plays that part. AI Connect itself is the published package. To test a real account, connect one on the page and press "Run the checks on" it.
- **The shop's MCP server runs inside the page.** AI Connect speaks real MCP to it, but no network is involved.
- **One setup has a tool loop written here.** The OpenAI SDK's Responses API leaves the loop to the site, so the timing table leaves it out.
- **The attacks are 8 known ones.** A leak in the model's own words, such as a discount code on its own, passes unless the site lists it in `denyPatterns`.

## Run it

You need Node.js 22.18 or later.

```bash
npm ci
npm run dev     # the page
npm test        # the same checks, in Node.js
```

`reproductions/run.sh` shows the sign in bug on AI Connect's own newest code, without this page, and then on the branch with the fix. It also shows a second bug: when a visitor's OpenRouter key has expired, their next question disappears with no message. It needs Node.js 26. The same script runs under Actions, "Reproduce the bugs".

`npm test` also breaks the wallet on purpose, by losing a turn, a tool call, a tool result or the end of the JSON, and expects the right check to fail for every SDK. A table full of passes means nothing if the checks cannot fail.

## How it is put together

| File | What it does |
| --- | --- |
| [`src/bench/signIn.ts`](src/bench/signIn.ts) | The guest who signs in and orders. |
| [`src/bench/speed.ts`](src/bench/speed.ts) | The five lookups and when each one ran. |
| [`src/bench/fooled.ts`](src/bench/fooled.ts) | The 8 attacks and the model that obeys them. |
| [`src/bench/checks.ts`](src/bench/checks.ts) | The 7 questions and what counts as a pass. |
| [`src/bench/adapters/`](src/bench/adapters) | One file per SDK. |
| [`src/bench/shopServer.ts`](src/bench/shopServer.ts) | Real MCP servers that run inside the page. |

`vendor/` holds AI Connect 0.1.30 built with both changes. AI Connect is under the Apache License 2.0, and its licence is inside the package. Everything else here is under the MIT licence.

This is an independent project. TensorPass did not make or review it.
