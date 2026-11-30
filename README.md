<p align="center">
  <a href="https://mitome.84.46.247.92.sslip.io">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/banner-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/banner-light.png" />
      <img src=".github/assets/banner-light.png" width="960" alt="Mitome 認め. Forms that check, without collecting. Private forms, fair spots and tickets, proven on Midnight. Beside it, a live event form on Midnight Preview with its Registration card, and a recorded answer's receipt: proof made on this device in 8.6 s, checked by the form's contract on Midnight Preview, fee paid by Mitome." />
    </picture>
  </a>
</p>

<h1 align="center">Mitome · 認め</h1>
<p align="center"><b>Forms that check, without collecting.</b><br/>Private forms, fair spots and tickets, proven on Midnight.</p>

<p align="center">
  <a href="https://mitome.84.46.247.92.sslip.io/#demo"><b>Answer a live form (1 min)</b></a>
  &nbsp;·&nbsp;
  <a href="https://app.mitome.84.46.247.92.sslip.io/try"><b>Try it free, no sign-up</b></a>
  &nbsp;·&nbsp;
  <a href="#try-it-in-five-minutes"><b>Judge's walkthrough</b></a>
  &nbsp;·&nbsp;
  <a href="https://app.mitome.84.46.247.92.sslip.io/f/ze7w9mw1/entries"><b>A live draw on Preview</b></a>
  &nbsp;·&nbsp;
  <a href="https://docs.mitome.84.46.247.92.sslip.io"><b>Docs</b></a>
  &nbsp;·&nbsp;
  <a href="https://mitome.84.46.247.92.sslip.io"><b>Website</b></a>
</p>

People prove facts instead of handing over their data, with a zero-knowledge proof made in their own browser; only your team reads the answers. Mitome is a form builder with that built in: sign-ups and surveys that check age, country, a real person, a work email, an account or a token; fair spots handed out first come or by a draw anyone can rerun; tickets checked at the door; and AI agents that build forms but never read them. Every form gets its own contract on Midnight, which takes one entry per person and records every entry with a receipt. Nobody needs a wallet to answer: Mitome pays the fees. While someone answers, the page shows the proof being made on their device, and their receipt names the contract on Midnight that checked it.

This project is built on the Midnight Network.

Built for the **Midnight Buildathon, Wave 3** · track **Build Privacy-First Apps on Midnight**. Jump to [how Mitome meets the hackathon](#how-mitome-meets-the-hackathon).

*Mitome* (認め) is the small personal seal used in Japan to approve a document without signing your full name. That's the idea: approval without identity.

## At a glance

| | |
|---|---|
| **What it is** | A form builder (events, sign-ups, surveys) where people prove facts with zero-knowledge proofs instead of typing them, and each form is its own Compact contract on Midnight |
| **Who it's for** | Anyone handing out something scarce or restricted: event hosts, drops, grants, beta programs, communities |
| **Try it** | [Answer the live demo form](https://mitome.84.46.247.92.sslip.io/#demo) on the landing page in a minute, or [start a workspace](https://app.mitome.84.46.247.92.sslip.io/try) with no email or wallet |
| **On Midnight** | One contract per form ([`form.compact`](packages/contract/contract/form.compact)); proofs made in the browser ([`engine.worker.ts`](apps/web/src/features/respond/engine.worker.ts)); one entry per person by nullifier; DUST fees sponsored ([`walletless.ts`](packages/contract/src/walletless.ts)); a draw seeded by a future block and sealed with `recordDraw` ([`draw.ts`](packages/contract/src/draw.ts)) |
| **Privacy** | Answers sealed in the browser to the team's keys; checks share only "passed"; Mitome stores sealed answers it can't open ([who sees what](#who-sees-what)) |
| **Proof it's live** | A lottery drawn by Preview block #252,859 that anyone can [rerun](https://app.mitome.84.46.247.92.sslip.io/f/ze7w9mw1/entries); the demo form's contract [`6d7e2409…ad1af9`](https://preview.midnightexplorer.com/contracts/0x6d7e2409835fbca8ec239f6c2fb9a2d3e51f32be94f8626c3cd1692876ad1af9) ([all proof](#proof)) |
| **AI agents** | A remote MCP server: Claude, ChatGPT or Cursor build and publish forms, never read answers ([`apps/api/src/mcp`](apps/api/src/mcp)) |
| **Networks** | Midnight Preview and Preprod, live from one server |

**Reviewing with an AI?** Read this README and [`llms-full.txt`](https://docs.mitome.84.46.247.92.sslip.io/llms-full.txt) (the whole docs as one file); the [repository layout](#repository-layout) says where each part lives.

## The problem

Anything scarce or restricted handed out online (20 seats at a supper club, 100 pairs of sneakers, a place in a grants round) has to answer two questions: is this person allowed, and did they enter only once? Today an organiser answers them like this:

1. Make a form that asks for a name, an email and a birthday, sometimes a photo of an ID.
2. Clean the spreadsheet by hand: one person under three emails, bots, people under age.
3. Pick the winners privately, with a spreadsheet formula or a random-name website.
4. Email the winners, then check names or ticket screenshots at the door.

Everyone who entered has handed personal data to a spreadsheet they'll never see again. Nobody who lost can tell whether the draw was fair, and a screenshot of a ticket works as well as the ticket.

Form builders collect whatever you ask: to stop repeat entries they make people sign in or trust a cookie, and to check an age they ask for the birthday itself. Identity services do confirm a passport, but then they hold the document. Nothing lets people prove they qualify without handing over the data, or lets anyone check the draw.

## The idea

With Mitome the organiser makes a form on one page (or picks a template), publishes, and reads the answers. Everything else is proven:

- **The checks are proofs.** "You are 18 or older" comes from the passport's chip through ZKPassport; "your email is at acme.com" from a one-time code. The person's browser turns the pass into a zero-knowledge proof for the form's contract. The form learns the fact, never the birthday, the passport or the address.
- **One entry per person is a rule on Midnight.** Each form deploys its own Compact contract. An entry carries a nullifier: a number derived from the person's checked identity and this form, the same every time they try, unlinkable across forms. The contract refuses a second one.
- **Answers are sealed in the browser** to the team's keys (X25519). Mitome stores them and can't open them; the team's browsers do.
- **The draw is a future Midnight block.** A minute after entries close, the first new block's hash picks the winners. A team member seals the result in the contract, once. Anyone can rerun it.
- **Tickets re-sign themselves** every 20 seconds with the entry's one-time key; the door checks them against Midnight and lets each in once.
- **You can see it happen.** While someone answers, a pill shows the proof being made on their device, with a clock. The receipt says where the proof was made, which contract on Midnight checked it, and that Mitome paid the fee.

<p align="center">
  <img src=".github/assets/live/event.png" width="560" alt="A live event form on Midnight Preview: cover, Workshop seats, Thursday 10 December, Online, and a Registration card with 28 of 30 spots left, Book a seat and a ticket for the door; Protected by Midnight, 2 entered" />
  &nbsp;
  <img src=".github/assets/live/receipt-card.png" width="380" alt="A recorded answer's receipt on Midnight Preview: Recorded on Midnight; Proof, made on this device in 8.6 s; Checked by, this form's contract on Midnight Preview; Fee, paid by Mitome, so you need no wallet" />
</p>
<p align="center"><sub>Both from the live app on Midnight Preview, 30 November 2026: an event form, and the receipt after answering the <a href="https://mitome.84.46.247.92.sslip.io/#demo">demo form</a>.</sub></p>

### One lottery, start to finish (on Preview, 24 November 2026)

A fresh guest workspace on the hosted app, following the [judge's walkthrough](#try-it-in-five-minutes) step by step (driven by a script, with three separate browsers for the entries):

| Step | What happened |
|---|---|
| Publish | **Ticket lottery** template, 2 winners, closing 8 minutes later. Its contract went live on Preview in 17 s: [`103a40a6…f978f5`](https://preview.midnightexplorer.com/contracts/0x103a40a636eb815991838833ac072db0cb1202fbc228b7b73187e332a3f978f5) |
| Enter | Ada, Ken and Grace entered from three separate browsers, no account and no wallet. Each proof was made in their own browser; each entry was recorded on Midnight about 20 to 25 s after Submit |
| Draw | Entries closed at 15:19 UTC. Preview block **#252,859** (15:20:00 UTC, the first block a minute later) seeded the draw: 2 winners from 3 entries, entries `af0323c9` and `b544b433` |
| Seal | Opening **Results** (now called **Responses**) signed the result in the team member's browser with the workspace key and called `recordDraw` (15:21 UTC, transaction `00d05ad3…87dde8d08`); the contract now holds it for good |
| Check | On the [public entries page](https://app.mitome.84.46.247.92.sslip.io/f/ze7w9mw1/entries), **Run the check** reread the block, the receipts and the sealed result from Midnight and reran the draw in the browser: the dice roll is the first block a minute after closing; 3 entries on Midnight, 3 in the draw; the same winners; the sealed fingerprint matches |

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/live/entries-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset=".github/assets/live/entries-light.png" />
    <img src=".github/assets/live/entries-light.png" width="560" alt="The lottery's public entries page on Midnight Preview after Run the check: 3 people entered, 2 winners drawn by Midnight block #252,859; Entries open, The dice roll and Sealed on Midnight ticked; winners af0323c9 and b544b433; and four checks passed, ending with The fingerprint sealed on Midnight matches" />
  </picture>
</p>
<p align="center"><sub>The same lottery's public entries page, re-shot on 30 November 2026 after <b>Run the check</b>.</sub></p>

### Who sees what

| | The answers | Who answered | Passport, email, account, wallet | That an answer was counted |
|---|---|---|---|---|
| **The person** | Yes, their own | Yes | Yes, their own | Yes, their receipt |
| **The form's team** | Yes, opened with their own keys | No, unless a question asks | No, only "passed" | Yes |
| **Mitome's servers** | No, stored sealed | [See the docs](https://docs.mitome.84.46.247.92.sslip.io/answering/who-sees-what) | [See the docs](https://docs.mitome.84.46.247.92.sslip.io/answering/who-sees-what) | Yes |
| **Everyone on Midnight** | No | No | No | Yes: which form, when, how many |

## Try it in five minutes

Everything below runs on the hosted app, on Midnight's Preview network. No email, no wallet, no install.

**One minute:** answer the [live demo form](https://mitome.84.46.247.92.sslip.io/#demo) on the landing page. Watch the pill at the bottom-left while you answer, then read your receipt: where the proof was made, the contract that checked it, the fee. (The first proof on a device waits about a minute while the prover downloads its files.)

**The whole loop, as an organiser:**

1. **Open** [app.mitome…/try](https://app.mitome.84.46.247.92.sslip.io/try) (or **Try it free** on the landing page). You get a real guest workspace with its own keys.
2. **Pick Ticket lottery** under "Your workspace is ready". The form opens on its **Overview**.
3. **Remove the passport step** so you can enter without the ZKPassport app: in **Questions**, hover **Confirm you're one real person** in the list on the left, open its **⋯** menu, **Delete**. (Keep it if you have a passport and the [ZKPassport](https://zkpassport.id) app.)
4. **Settings:** under **Spots**, set **Winners** to 2; under **Event and tickets**, set **Place** to "Online"; under **When it's open**, set **Closes** to about 10 minutes from now. **Overview** now says "Ready to publish".
5. **Publish → Publish.** About 20 to 50 seconds later the form has its own contract on Preview ("Your form is live"); **Overview** shows it under **On Midnight Preview** with a link to Midnight Explorer.
6. **Enter it** from two or three browsers: your phone, another browser, or another browser profile. Copy the link from **Overview**, press **Enter the draw**, type a name. Each one ends on "Recorded on Midnight" with its receipt. Try again from the same browser: "You've already answered this form".
7. **Wait for the close.** A minute or two later, open **Responses** in the browser you published from (a guest workspace's keys live in that browser until you keep it): the **Draw** panel shows the block that picked the winners and seals the result on Midnight.
8. **Check it yourself:** press **Public entries**, then, under **Check it yourself**, **Run the check**. Your browser rereads Midnight and reruns the draw. A winner's receipt shows **You won** with **Claim my spot**; the others show **Not this time**.

To keep the workspace, press **Keep it** in the strip under the top bar and add a passkey or an email. More in the [guide](https://docs.mitome.84.46.247.92.sslip.io/guide/try-it).

## Demo

<p align="center">
  <a href="https://app.mitome.84.46.247.92.sslip.io/f/ze7w9mw1/entries">
    <img src=".github/assets/demo-cover.png" width="860" alt="Live on Midnight Preview: a draw anyone can rerun. The lottery from the journey above, 3 people entered, Midnight block #252,859 picked 2 winners; Open the live draw" />
  </a>
</p>

The cover opens the lottery from the journey above, live on Preview: press **Run the check** to rerun its draw against Midnight from your own browser. A recorded demo video isn't published yet; the [live demo form](https://mitome.84.46.247.92.sslip.io/#demo) is the quickest way to see an answer proven and recorded.

## How it works

<p align="center">
  <a href="https://docs.mitome.84.46.247.92.sslip.io/build">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/system-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/system-light.png" />
      <img src=".github/assets/system-light.png" width="960" alt="Mitome's parts: the owner's and the person's browsers, the door's phone, Mitome's API, checker, proof server and database, AI agents over MCP, notifications, and Midnight with one contract per form" />
    </picture>
  </a>
</p>
<p align="center"><a href="https://docs.mitome.84.46.247.92.sslip.io/build">Open the detailed map</a> · <a href=".github/diagrams/readme-system.mmd">Edit the Mermaid source</a></p>

**The draw**, the journey above as a sequence:

<p align="center">
  <a href="https://docs.mitome.84.46.247.92.sslip.io/midnight/fair-draw">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/draw-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/draw-light.png" />
      <img src=".github/assets/draw-light.png" width="960" alt="The draw: people enter with proofs, the contract stops taking entries at closesAt, the first block 60 seconds later seeds the draw, Mitome works out the winners, a team member's browser seals the fingerprint with recordDraw, and anyone reruns it" />
    </picture>
  </a>
</p>
<p align="center"><a href="https://docs.mitome.84.46.247.92.sslip.io/midnight/fair-draw">Open the fair draw in the docs</a> · <a href=".github/diagrams/readme-draw.mmd">Edit the Mermaid source</a></p>

**One checked answer**, from the person's browser to the owner's results:

<p align="center">
  <a href="https://docs.mitome.84.46.247.92.sslip.io/midnight/one-answer">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset=".github/assets/answer-dark.png" />
      <source media="(prefers-color-scheme: light)" srcset=".github/assets/answer-light.png" />
      <img src=".github/assets/answer-light.png" width="960" alt="One answer with a work-email check: the checker sends a code and signs a pass, the browser proves submitChecked while the person answers, Mitome adds the fee and submits, Midnight records the receipt, and the owner's browser opens the answer and checks it against the receipt" />
    </picture>
  </a>
</p>
<p align="center"><a href="https://docs.mitome.84.46.247.92.sslip.io/midnight/one-answer">Open one answer in the docs</a> · <a href=".github/diagrams/readme-answer.mmd">Edit the Mermaid source</a></p>

### Built on Midnight

| Piece | What it does here | Where |
|---|---|---|
| **Compact contract**, one per form | Takes an entry only with a valid proof and an unused nullifier; enforces opening and closing times, pause and close; holds the team's answer keys; seals the draw once (`submitChecked`, `submitOpen`, `setPhase`, `addAnswerKey`, `removeAnswerKey`, `recordDraw`) | [`packages/contract/contract/form.compact`](packages/contract/contract/form.compact) |
| **Proofs in the person's browser** | A web worker builds and proves the entry while they answer (5 to 12 s once the prover is loaded, usually done before Submit); a pill on the page shows it and the receipt records it; no wallet, no extension | [`apps/web/src/features/respond/engine.worker.ts`](apps/web/src/features/respond/engine.worker.ts) |
| **Fee sponsorship with DUST** | Mitome's server adds the DUST fee to the person's proven transaction and submits it, so nobody needs tokens | [`packages/contract/src/walletless.ts`](packages/contract/src/walletless.ts), [`apps/api/src/midnight/chain.ts`](apps/api/src/midnight/chain.ts) |
| **Owner signatures in-circuit** | Pausing, closing, team keys and sealing a draw are Jubjub Schnorr signatures the contract checks against the form's owner key | [`packages/contract/src/signing.ts`](packages/contract/src/signing.ts) |
| **The fair draw** | Seed from a Midnight block hash, winners by lowest ticket, a fingerprint sealed with `recordDraw`; the same code runs on the server and in anyone's browser | [`packages/contract/src/draw.ts`](packages/contract/src/draw.ts) |
| **The indexer** | Browsers read the team's keys, receipts and the draw straight from Midnight's indexer, so the integrity check and the draw check don't trust Mitome (on Preprod through a read-only window that adds the Blockfrost key) | [`apps/web/src/features/results/read-chain.ts`](apps/web/src/features/results/read-chain.ts) |
| **Midnight.js 5.0.1**, compact-runtime 0.21.0, proof server 9.0.2 | Deploys, providers, the local network for tests | [`packages/contract/src/providers.ts`](packages/contract/src/providers.ts) |

Both of Midnight's public test networks are live from one server: **Preview** (guests and everyone) and **Preprod** (kept workspaces).

## How Mitome meets the hackathon

The required build: "Build privacy-enhanced applications using Midnight's ZK technology."

| Requirement or criterion | How Mitome meets it | Check it |
|---|---|---|
| "at least one Compact contract that compiles successfully" | The form contract, compiled in CI on every push with Compact 0.36.1 | [`form.compact`](packages/contract/contract/form.compact) · [CI](.github/workflows/ci.yml) |
| "meaningful Midnight-related functionality" | Each form is a contract; entries are zero-knowledge proofs made in the browser; one per person by nullifier; owner actions and the draw are signed and checked in-circuit; fees sponsored in DUST | [Midnight in the docs](https://docs.mitome.84.46.247.92.sslip.io/midnight) |
| Engineering & Implementation (40) | Contract simulator tests and encryption and schema tests in CI, a devnet suite against a local Midnight network (`npm run test:local`); a typed monorepo (contract, crypto, form schema, API, checker, web); proofs in a worker; stale proofs rebuilt and resent by themselves | [`packages/contract/src/test`](packages/contract/src/test) · [measurements](packages/contract/MEASUREMENTS.md) |
| Quality Assurance & Reliability (15) | Live on Preview and Preprod; the owner's browser checks every stored answer against its receipt on Midnight ("All N verified"); a docs site fact-checked against the code | [Results integrity check](https://docs.mitome.84.46.247.92.sslip.io/guide/results) |
| Product & Vision (15) | A whole form builder (15 question types, logic, themes, embeds, webhooks, teams) with privacy as its core: checks, sealed answers, fair spots, tickets | [Guide](https://docs.mitome.84.46.247.92.sslip.io/guide) |
| User Experience & Design (15) | Answering looks like any form (no wallet, no extension, keyboard or tap), and the proof is visible while it's made; event forms open on an event page with a Registration card that says what you prove; a guest workspace in one click; New form on one page; light and dark | [Try it](#try-it-in-five-minutes) |
| Communication (10) | This README, the docs at their own address, diagrams, and a public entries page anyone can check | [Docs](https://docs.mitome.84.46.247.92.sslip.io) |
| Business Development & Viability (5) | Built for the people who hand out scarce things: event hosts, drops, grants, beta programs, communities; AI agents can set forms up from Claude, ChatGPT or Cursor | [Events and spots](https://docs.mitome.84.46.247.92.sslip.io/events) |
| Apache-2.0 for the Midnight code | The whole repository | [`LICENSE`](LICENSE) |
| New work in this Wave | Every commit in this repository was made during Wave 3 (from 2026-11-20) | `git log` |

## Proof

| What | Where |
|---|---|
| The lottery from the journey, on Preview | Contract [`103a40a6…f978f5`](https://preview.midnightexplorer.com/contracts/0x103a40a636eb815991838833ac072db0cb1202fbc228b7b73187e332a3f978f5) · [public entries page](https://app.mitome.84.46.247.92.sslip.io/f/ze7w9mw1/entries) |
| The demo form on the landing page, on Preview (published 30 November 2026 through Mitome's MCP tools; answer it yourself) | Contract [`6d7e2409…ad1af9`](https://preview.midnightexplorer.com/contracts/0x6d7e2409835fbca8ec239f6c2fb9a2d3e51f32be94f8626c3cd1692876ad1af9) · [the form](https://app.mitome.84.46.247.92.sslip.io/f/vk0jx8g0) |
| A checked form on Preprod (work-email check, answered from a phone-sized browser, "All 1 verified") | Contract `541e9182…055e0`, published in 21 s (block 3,547,819); answer recorded in 28.2 s (block 3,547,846) |
| Timings and fees, measured | [`packages/contract/MEASUREMENTS.md`](packages/contract/MEASUREMENTS.md): proof in the browser 12.4 s warm; Submit to the thank-you screen 0.15 s when the proof is ready; recorded on Midnight in about 18 to 28 s; a form costs about 5.5 DUST to deploy and an answer 0.36 DUST |
| Tests | `npm run test:sim -w @mitome/contract` (contract simulator), `npm test -w @mitome/crypto -w @mitome/form-schema`; all run in [CI](.github/workflows/ci.yml) |

## The rest of the product

- **Builder:** New form on one page (cover, name, when and where, what people prove, spots, tickets); each form's Overview (next steps, its link, what still blocks publishing, its contract on Midnight); 15 question types, a welcome screen, endings, logic jumps and scores, themes and covers, version history, undo; 15 templates, from an RSVP to a community vote. [New form and Overview](https://docs.mitome.84.46.247.92.sslip.io/guide/new-form)
- **Checks:** minimum age, country, real person and identity (passport via ZKPassport), work email or your own list, GitHub/Discord/X accounts, token balances on Ethereum or Base, wallet lists. [Checks](https://docs.mitome.84.46.247.92.sslip.io/guide/checks)
- **Events and spots:** first come or a fair draw, winners' claims sealed to the team, signed updates to everyone who entered, event details with calendar and reminders, tickets and check-in with door links for volunteers. [Events and spots](https://docs.mitome.84.46.247.92.sslip.io/events)
- **Responses:** opened in the team's browsers, summary charts, a table, a guest list, CSV, and the integrity check against Midnight. [Responses](https://docs.mitome.84.46.247.92.sslip.io/guide/results)
- **Sharing:** a link, a QR code, embeds (inline, popup, slider, full page), signed webhooks. [Publishing](https://docs.mitome.84.46.247.92.sslip.io/guide/publishing)
- **Teams:** up to 8 members, each reading answers with their own key; passkeys; a verified-domain badge; a daily email. [Team](https://docs.mitome.84.46.247.92.sslip.io/guide/team)
- **AI agents:** connect Claude, ChatGPT or Cursor over MCP to build, check and publish forms; they never see an answer. [AI agents](https://docs.mitome.84.46.247.92.sslip.io/agents)

## Run it locally

You need Node 22, npm 11.10 or later, Docker and the Compact compiler 0.36.1.

```bash
npm ci
npm run env:up -w @mitome/contract                 # local Midnight node, indexer, proof server
docker compose -f infra/compose.yml up -d --wait   # Postgres
npm run compile -w @mitome/contract
npm run setup:dev -w @mitome/api                   # development secrets, git-ignored
```

Then run `npm run dev -w @mitome/api`, `npm run dev -w @mitome/verify` and `npm run dev -w @mitome/web`, each in its own terminal, and open the web app. Without an email key, sign-in links and codes are written to `.mail/`. Details, Preview and Preprod: [Self-host](https://docs.mitome.84.46.247.92.sslip.io/build/self-host).

## Repository layout

| Path | What |
|---|---|
| `packages/contract` | The Compact contract, its TypeScript API (providers, walletless answers, signing, the draw) and tests |
| `packages/crypto` | Sealing answers to the team's keys, vaults, tickets |
| `packages/form-schema` | The form document, its rules hash and validation |
| `packages/db`, `packages/ui` | Database schema and migrations; shared components and design tokens |
| `apps/web` | The app: editor, results, the form people answer, receipts, tickets, check-in |
| `apps/api` | Accounts, forms, publishing and fee sponsorship, draws, tickets, webhooks, the MCP server for agents |
| `apps/verify` | The checker: ZKPassport, email codes, accounts, wallets; signs passes |
| `apps/docs`, `apps/site` | The docs and the landing page |
| `infra`, `examples` | Local Postgres; a webhook receiver example |

## Honest limits

- **Test networks only.** Mitome runs on Midnight's Preview and Preprod, on one self-hosted server, at the server's own addresses until it has a domain.
- **The first proof on a device is slow to start.** The prover downloads its files once (about a minute on the hosted app); after that a proof takes 5 to 12 seconds and is usually ready before Submit.
- **The checker is trusted.** It verifies emails, accounts and wallets, so it sees them while checking, and it signs the passes the contract accepts. It can't read answers. [Security](https://docs.mitome.84.46.247.92.sslip.io/build/security)
- **Without checks, one entry means one per browser.** A Real person or Identity check makes it one per person.
- **Account checks need keys.** The hosted checker has no GitHub, Discord or X app keys yet, so account checks work only when self-hosted with your own. Wallet checks need a wallet in the browser (no WalletConnect yet).
- **The response limit and the door's record of a used ticket are kept by Mitome**, not on chain; the contract keeps the entries, the times and the draw.

## Credits and licence

Built with Midnight's Compact, Midnight.js and proof server, ZKPassport, and the open-source libraries listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md). Licensed under [Apache-2.0](LICENSE).
