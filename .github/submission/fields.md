# AKINDO submission: Midnight Buildathon, Wave 3

Ready to paste, in the order the form asks. Limits are from AKINDO's form code (read 2026-11-12); a field
without a published limit is marked so. Character counts were taken with `wc -m`.

## Product

**Name**

Mitome

**Tagline** (no published limit; kept under 200 characters)

Private forms on Midnight: people prove facts with a zero-knowledge proof made in their own browser instead of handing over their data, and every entry, draw and ticket can be checked.

**GitHub repository**

Blockchain-Oracle/mitome

**Deliverable URL**

https://mitome.84.46.247.92.sslip.io

(The landing page: a live form to answer in a minute, and **Try it free** for a workspace with no sign-up.)

**Product Category** (up to 3, 25 characters each)

- Privacy
- Events & Ticketing
- Forms & Surveys

**Description** (Markdown, no published limit)

> Forms that check, without collecting. Private forms, fair spots and tickets, proven on Midnight.
>
> Anything scarce or restricted handed out online (20 seats at a supper club, 100 pairs of sneakers, a place in a grants round) has to answer two questions: is this person allowed, and did they enter only once? Today organisers answer them by collecting birthdays, ID photos and emails into a spreadsheet, picking winners privately, and checking screenshots at the door. Everyone hands over their data, and nobody who lost can tell whether the draw was fair.
>
> Mitome is a form builder where people prove facts instead: age, country, a real person (passport via ZKPassport), a work email, an account or a token, turned into a zero-knowledge proof in their own browser. Every form gets its own Compact contract on Midnight that takes one entry per person and records every entry with a receipt. While someone answers, the page shows the proof being made on their device; the receipt names where it was made, the contract that checked it, and that Mitome paid the fee. Answers are sealed in the browser to the team's keys. Spots go first come or by a draw seeded from a future Midnight block, sealed in the contract and rerunnable by anyone. Winners get tickets that re-sign themselves every 20 seconds and are checked at the door. Nobody needs a wallet: Mitome pays the fees in DUST. AI agents (Claude, ChatGPT, Cursor) can build and publish forms over MCP, and never see an answer.
>
> Watch the demo (3:33): https://youtu.be/YB6dJf89XMY · Pitch deck: https://mitome.84.46.247.92.sslip.io/pitch · Answer a live form in a minute: https://mitome.84.46.247.92.sslip.io/#demo · Try it free, no sign-up: https://app.mitome.84.46.247.92.sslip.io/try · A live draw on Preview you can rerun: https://app.mitome.84.46.247.92.sslip.io/f/ze7w9mw1/entries · Docs: https://docs.mitome.84.46.247.92.sslip.io (whole docs for AI review: https://docs.mitome.84.46.247.92.sslip.io/llms-full.txt)

## Wave submission

**Updates in this Wave** (limit 3,000 characters)

Mitome is new in Wave 3: the first commit is from 20 November 2026.

What we built, all live on Midnight Preview and Preprod:

1. A Compact contract per form (packages/contract/contract/form.compact): an entry is accepted only with a valid zero-knowledge proof and an unused nullifier, so one per person; opening and closing times, pause and close are enforced on chain; owner actions are Jubjub Schnorr signatures checked in-circuit; a draw result is sealed once with recordDraw. Simulator tests run in CI; a devnet suite runs against a local network.

2. Answering with no wallet: the person's browser proves the entry in a web worker while they answer (5 to 12 s once the prover is loaded, usually done before Submit) and seals the answers to the team's keys; Mitome's server adds the DUST fee and submits. Recorded on Midnight in about 20 s. A pill on the page shows the proof being made, and the receipt records where.

3. Checks as proofs: minimum age, country, real person and identity from a passport through ZKPassport; work email or your own list; token balances on Ethereum or Base; wallet lists. The form learns the fact, never the data.

4. Fair spots: first come, or a draw seeded by the first Midnight block 60 s after entries close, worked out from the receipts in the contract, sealed by the team, and rerunnable by anyone on the public entries page. Winners claim with a note sealed to the team; the team posts signed updates to everyone who entered.

5. Tickets and check-in: codes signed every 20 seconds by the entry's one-time key, scanned by a phone at the door and checked against the entry's key on Midnight; door links for volunteers; guests per ticket.

6. A whole form builder around it: 15 question types, logic, themes and covers, templates, version history, embeds, signed webhooks, teams with their own keys, a daily email, reminders, AI agents over MCP (Claude, ChatGPT, Cursor) that build and publish forms without seeing answers, and a guest trial with no email.

7. Shipped: hosted app, docs and landing page on our own server, Preview and Preprod from one API.

8. A redesign of every screen: New form on one page, each form's Overview (next steps, its link, what blocks publishing, its contract on Midnight), event pages with a Registration card that says what you prove, a guest workspace in one click, light and dark in Midnight's own colours, and a live demo form on the landing page.

All 20 transactions so far are linked in the README, each on Midnight Explorer.

Watch the demo (3:33): https://youtu.be/YB6dJf89XMY
Pitch deck: https://mitome.84.46.247.92.sslip.io/pitch
Answer a live form in a minute: https://mitome.84.46.247.92.sslip.io/#demo
Try it free, no sign-up: https://app.mitome.84.46.247.92.sslip.io/try
A live draw on Preview you can rerun: https://app.mitome.84.46.247.92.sslip.io/f/ze7w9mw1/entries
Docs: https://docs.mitome.84.46.247.92.sslip.io
Code and README: https://github.com/Blockchain-Oracle/mitome

**Declared build goals** (milestones; no published limit)

1. A Compact contract per form: entries only with a valid proof and an unused nullifier, open and close times, pause and close, team answer keys, a draw sealed once. Done.
2. Answering in any browser with no wallet: proofs in a web worker, DUST fees sponsored by the server. Done.
3. Checks as proofs: passport (ZKPassport), work email, lists, accounts, tokens, wallets. Done (account checks need app keys on the hosted checker).
4. Fair spots: first come and a draw from a future Midnight block that anyone can rerun; winners' claims and signed updates. Done.
5. Tickets and check-in: codes that re-sign every 20 seconds, checked at the door against Midnight, door links for volunteers. Done.
6. Live on Preview and Preprod, a guest workspace in one click, a live demo form on the landing page, docs and a landing page. Done.
7. Next: a domain of its own, WalletConnect for wallet checks on phones, a second independent checker.

## Links to put in the text

| Item | Link | Status |
|---|---|---|
| GitHub repository (public, topic `midnightntwrk`) | https://github.com/Blockchain-Oracle/mitome | Topics `midnightntwrk` and `compact` set; description and website set. **Still private: Abu makes it public** |
| README | https://github.com/Blockchain-Oracle/mitome#readme | Ready |
| Live app | https://app.mitome.84.46.247.92.sslip.io | Live |
| Docs | https://docs.mitome.84.46.247.92.sslip.io | Live |
| Website | https://mitome.84.46.247.92.sslip.io | Live |
| A live draw on Preview | https://app.mitome.84.46.247.92.sslip.io/f/ze7w9mw1/entries | Live |
| The demo form (answer it) | https://app.mitome.84.46.247.92.sslip.io/f/vk0jx8g0, embedded at https://mitome.84.46.247.92.sslip.io/#demo | Live |
| Docs for AI review | https://docs.mitome.84.46.247.92.sslip.io/llms-full.txt | Live |
| Slide deck | https://mitome.84.46.247.92.sslip.io/pitch (PDF: https://mitome.84.46.247.92.sslip.io/pitch/mitome-pitch.pdf) | Live |
| Demo video or video pitch | https://youtu.be/YB6dJf89XMY (with chapters: https://mitome.84.46.247.92.sslip.io/demo) | Uploaded; **must be Public or Unlisted** |

## Images to upload (gallery order)

The repository is private, so upload these files rather than linking them. Captions say what each proves.

| # | File | Caption |
|---|---|---|
| 1 | `.github/assets/banner-light.png` | Forms that check, without collecting: a live event form on Midnight Preview and a recorded answer's receipt (proof made on the device, checked by the form's contract, fee paid by Mitome). |
| 2 | `.github/assets/live/receipt.png` | After answering the live demo form: "Recorded on Midnight", the proof made on this device in 8.6 s, the contract that checked it, no wallet needed. |
| 3 | `.github/assets/live/entries-light.png` | A lottery drawn by Midnight Preview block #252,859: anyone presses Run the check and their browser reruns the draw from Midnight's public data. |
| 4 | `.github/assets/live/event.png` | An event form: the Registration card says what you prove; spots left and a ticket for the door. |
| 5 | `apps/docs/public/shots/wide/form-overview.webp` | A form's Overview: its page and link, and the contract on Midnight that checks every entry. |
| 6 | `apps/docs/public/shots/wide/new-form.webp` | New form on one page: what people prove (a zero-knowledge proof on their own device), spots and tickets. |

