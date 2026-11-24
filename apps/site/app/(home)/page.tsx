import { Accordion, Accordions } from "fumadocs-ui/components/accordion"
import { ArrowRight, Check, X } from "lucide-react"
import Link from "next/link"
import { Diagram } from "@/components/diagram"
import { Flow, Layers, Stats } from "@/components/flow"
import { Tile } from "@/components/home/tile"
import { LogoCloud } from "@/components/logo-cloud"
import { Mark, MidnightMark } from "@/components/mark"
import { BRANDS } from "@/lib/brands"
import { DOCS, SITE, docs } from "@/lib/site"

/*
 * The front page: what Mitome is, for whom, and why Midnight, shown with real screens from the
 * running app (the demo workspace on a local Midnight network, captured by apps/site/scripts).
 */

const WIDE = "/shots/wide"
const PHONE = "/shots/phone"

function Section({ id, kicker, title, lead, children }: { id?: string; kicker?: string; title: string; lead?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="mx-auto w-full max-w-[76rem] px-5 py-20 sm:px-8 md:py-28">
      <div className="mb-10 max-w-[46rem] md:mb-14">
        {kicker ? <p className="mb-3 font-mono text-[12px] tracking-wide text-fd-muted-foreground uppercase">{kicker}</p> : null}
        <h2 className="text-[clamp(1.75rem,3.4vw,2.6rem)] leading-[1.08] font-semibold tracking-[-0.035em] text-balance">{title}</h2>
        {lead ? <p className="mt-4 text-[17px] leading-relaxed text-pretty text-fd-muted-foreground">{lead}</p> : null}
      </div>
      {children}
    </section>
  )
}

function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-fd-border">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 [background-image:radial-gradient(circle_at_1px_1px,color-mix(in_oklab,var(--foreground)_13%,transparent)_1px,transparent_0)] [background-size:22px_22px] [mask-image:radial-gradient(70%_60%_at_30%_25%,black,transparent_80%)]"
      />
      <div className="relative mx-auto grid w-full max-w-[76rem] gap-14 px-5 pt-16 pb-20 sm:px-8 md:pt-24 lg:grid-cols-[1fr_1.05fr] lg:items-center lg:gap-10">
        <div>
          <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-fd-border bg-fd-background px-3 py-1 text-[13px] text-fd-muted-foreground">
            <Mark size={14} className="text-fd-foreground" />
            {SITE.motto}
          </p>
          <h1 className="text-[clamp(2.4rem,5.6vw,4.1rem)] leading-[1.02] font-semibold tracking-[-0.045em] text-balance">{SITE.tagline}</h1>
          <p className="mt-6 max-w-[38rem] text-[18px] leading-relaxed text-pretty text-fd-muted-foreground">{SITE.description}</p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <a
              href={`${SITE.app}/sign-up`}
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-fd-primary px-5 text-[15px] font-medium text-fd-primary-foreground transition-opacity hover:opacity-85"
            >
              Try it now, no email <ArrowRight className="size-4" />
            </a>
            <Link
              href={docs("/guide/quickstart")}
              className="inline-flex h-11 items-center rounded-lg border border-fd-border bg-fd-background px-5 text-[15px] font-medium transition-colors hover:border-[var(--border-strong)]"
            >
              Make your first form
            </Link>
          </div>
          {/* "Built on Midnight" stays one unit; on a phone the second phrase takes its own line. */}
          <p className="mt-8 flex flex-wrap items-center gap-x-2 gap-y-1.5 text-[13px] text-fd-muted-foreground">
            <span className="inline-flex items-center gap-2 whitespace-nowrap">
              Built on <MidnightMark size={15} className="text-fd-foreground" /> <span className="font-medium text-fd-foreground">Midnight</span>
            </span>
            <span aria-hidden className="mx-1 hidden h-3.5 w-px bg-fd-border sm:block" />
            <span>A real workspace in seconds, on Midnight's Preview network</span>
          </p>
        </div>

        <div className="relative pb-10 lg:pb-0">
          <div className="overflow-hidden rounded-xl border border-fd-border bg-fd-background shadow-window">
            <div className="flex h-8 items-center gap-1.5 border-b border-fd-border bg-[var(--canvas)] px-3">
              <span className="size-2.5 rounded-full bg-fd-border" />
              <span className="size-2.5 rounded-full bg-fd-border" />
              <span className="size-2.5 rounded-full bg-fd-border" />
            </div>
            {/* biome-ignore lint/performance/noImgElement: a static export; the file is pre-sized */}
            <img src={`${WIDE}/editor-check.webp`} alt="The Mitome editor with a Minimum age check: the form learns 'You are 18 or older', never the date of birth, name or document" className="block h-auto w-full" />
          </div>
          <div className="absolute right-3 -bottom-2 w-[34%] max-w-[13rem] rounded-[2rem] bg-[#1c1e22] p-[2.4%] shadow-[0_30px_60px_-20px_rgb(0_0_0/0.5)] sm:-right-4 lg:-bottom-10">
            <div className="overflow-hidden rounded-[1.75rem] bg-black pt-[7%]">
              {/* biome-ignore lint/performance/noImgElement: a static export; the file is pre-sized */}
              <img src={`${PHONE}/respond-email-code.webp`} alt="Phone: the person proves their work email with a 6-digit code" className="block aspect-[390/844] w-full object-cover object-top" />
            </div>
          </div>
        </div>
      </div>
      <div className="relative border-t border-fd-border">
        <div className="mx-auto max-w-[76rem] px-5 sm:px-8">
          <LogoCloud brands={BRANDS} />
        </div>
      </div>
    </section>
  )
}

const TODAY = ["Upload a photo of your passport", "Type the email you want checked", "Paste your wallet address", "The form's owner keeps all of it, forever"]
const WITH = ["Prove it once, on your own phone or browser", "The form learns “yes”, nothing else", "No document, address or wallet is kept", "Only the form's team can read the answers"]

function Problem() {
  return (
    <Section
      kicker="The problem"
      title="A form shouldn't need your passport to know you're 18."
      lead="Sign-ups for events, grants, betas and airdrops need to know a few facts: old enough, from an allowed country, a real person, part of the team, holding the token. Today the only way to check is to collect the evidence. Then someone has to guard a pile of passports, emails and wallets."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-fd-border p-6">
          <p className="mb-4 text-[14px] font-semibold text-fd-muted-foreground">A normal form</p>
          <ul className="space-y-3">
            {TODAY.map((t) => (
              <li key={t} className="flex items-start gap-3 text-[15.5px]">
                <X className="mt-0.5 size-4 shrink-0 text-[var(--destructive)]" />
                {t}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-xl p-6" style={{ border: "1px solid var(--verified)", background: "color-mix(in oklab, var(--verified) 5%, var(--color-fd-card))" }}>
          <p className="mb-4 flex items-center gap-2 text-[14px] font-semibold">
            <Mark size={16} /> Mitome
          </p>
          <ul className="space-y-3">
            {WITH.map((t) => (
              <li key={t} className="flex items-start gap-3 text-[15.5px]">
                <Check className="mt-0.5 size-4 shrink-0 text-[var(--verified)]" />
                {t}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  )
}

function Journey() {
  return (
    <Section
      kicker="How an answer travels"
      title="Proven and sealed on their device. Recorded on Midnight. Read only by your team."
      lead="Nobody needs a wallet or an account to answer. Their browser does the private work while they type, so Submit is usually instant."
    >
      <Flow
        label="One answer, from the person to your results"
        steps={[
          { title: "Prove", note: "A passport scan, an email code, a sign-in or a wallet signature. Mitome's checker signs a pass." },
          { title: "Seal", note: "Their browser makes a zero-knowledge proof and encrypts the answers to your team's keys." },
          { title: "Record", note: "Mitome pays the fee. Midnight checks the proof and keeps a receipt: once per person.", accent: true },
          { title: "Read", note: "Your browser opens each answer with your key and checks it against its receipt." },
        ]}
      />
    </Section>
  )
}

function Features() {
  return (
    <Section kicker="Everything in the box" title="A form builder first. You'll only notice the privacy when it matters." lead="Fifteen question types, logic, themes and embeds, the way you'd expect from a modern form tool, with eight checks people prove instead of type.">
      <div className="grid gap-4 md:grid-cols-6">
        <Tile className="md:col-span-4" kind="wide" title="Checks, proven not typed" line="Age, country, real person, identity, work email, accounts, tokens and wallet lists. People see what the form learns and what's never shared." href={docs("/guide/checks")} src={`${WIDE}/editor-check.webp`} alt="A Minimum age check in the editor" />
        <Tile className="md:col-span-2" kind="phone" title="Feels like a normal form" line="One question at a time, keyboard first, on any phone." href={DOCS.answering} src={`${PHONE}/respond-nps.webp`} alt="A 0 to 10 question on a phone" />
        <Tile className="md:col-span-2" kind="phone" title="A receipt for every answer" line="Recorded on Midnight; the sender can delete their answer." href={docs("/answering/receipts")} src={`${PHONE}/respond-recorded.webp`} alt="The thank-you screen with its receipt recorded on Midnight" />
        <Tile className="md:col-span-4" kind="wide" title="Results you can verify" line="Opened in your browser with your key, every answer checked against Midnight. Mitome can't change or drop one without it showing." href={docs("/guide/results")} src={`${WIDE}/results-summary.webp`} alt="The results summary with its badge saying every answer is verified on Midnight" />
        <Tile className="md:col-span-3" kind="wide" title="Logic and hidden fields" line="Jumps, scores and values from the link." href={docs("/guide/logic")} src={`${WIDE}/editor-logic.webp`} alt="A logic rule sending detractors to a follow-up question" />
        <Tile className="md:col-span-3" kind="wide" title="On your site" line="Inline, popup, slider or full page, with one script tag." href={docs("/build/embed")} src={`${WIDE}/embed-popup.webp`} alt="A form in a popup on another site" />
      </div>
      <div className="mt-4 grid gap-4 text-[14.5px] sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Team of up to 8", "Each person reads answers with their own key.", docs("/guide/team")],
          ["Lists, hashed", "“On my list” checks without handing Mitome the list.", docs("/guide/lists")],
          ["Published by your domain", "A DNS-verified badge on every form.", docs("/guide/verified-domain")],
          ["Signed webhooks", "Sealed answers to your server, and a receiver that opens them.", docs("/build/webhooks")],
        ].map(([title, line, href]) => (
          <Link key={title} href={href} className="rounded-xl border border-fd-border p-5 transition-colors hover:border-[var(--border-strong)]">
            <p className="font-semibold">{title}</p>
            <p className="mt-1 text-fd-muted-foreground">{line}</p>
          </Link>
        ))}
      </div>
    </Section>
  )
}

function FairEntry() {
  return (
    <Section
      kicker="Spots, draws and tickets"
      title="Hand out what people sign up for, fairly. Then let the right people in."
      lead="First come, or winners a future Midnight block picks so nobody can rig the draw, not even you. Each spot gets a ticket a screenshot can't use, checked at the door from any phone."
    >
      <div className="grid gap-4 md:grid-cols-6">
        <Tile className="md:col-span-4" kind="wide" title="A draw anyone can rerun" line="The dice roll is a Midnight block nobody knew in advance; the result is sealed in the form's contract." href={docs("/events/draws")} src={`${WIDE}/entries-draw-checked.webp`} alt="The public entries page after Run the check, with the draw's checks passed" />
        <Tile className="md:col-span-2" kind="phone" title="You won" line="Winners claim with a note only your team can read." href={docs("/events/claims")} src={`${PHONE}/draw-won.webp`} alt="A winner's receipt on a phone: You won, with the claim form" />
        <Tile className="md:col-span-2" kind="phone" title="A ticket a copy can't use" line="Its code is re-signed every 20 seconds in the guest's own browser." href={docs("/events/tickets")} src={`${PHONE}/ticket.webp`} alt="A ticket on a phone: Admit two, a QR code with a live code bar" />
        <Tile className="md:col-span-4" kind="wide" title="Checked at the door" line="A phone's camera reads the ticket and checks it against Midnight. Volunteers get a link, not an account." href={docs("/events/check-in")} src={`${WIDE}/door-scan.webp`} alt="Check-in reading a ticket's QR code: Let them in" />
        <Tile className="md:col-span-3" kind="wide" title="The guest list, for your team only" line="Names come from answers only your team can open; the door sees entry numbers." href={docs("/events/check-in")} src={`${WIDE}/results-guests.webp`} alt="Results, Guests view with who is checked in" />
        <Tile className="md:col-span-3" kind="phone" title="Reminders without an email" line="Add to calendar, and a browser reminder a day and an hour before." href={docs("/events/event-details")} src={`${PHONE}/event-entered.webp`} alt="After entering: Add to calendar, Remind me and Share this form" />
      </div>
    </Section>
  )
}

function Agents() {
  return (
    <Section
      kicker="AI agents"
      title="Ask Claude for a form. It never sees an answer."
      lead="Mitome is a remote MCP server: Claude, ChatGPT or Cursor build, check and publish forms in your workspace after you allow it, with the real form shown in the chat. Answers stay sealed to your team's keys."
    >
      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr] lg:items-center">
        <div className="overflow-hidden rounded-xl border border-fd-border bg-fd-background shadow-window">
          {/* biome-ignore lint/performance/noImgElement: a static export; the file is pre-sized */}
          <img src={`${WIDE}/agent-consent.webp`} alt="The consent screen: Claude Code wants to work in Maya's workspace, what it may do, and that it can never read answers" className="block h-auto w-full" width={1600} height={900} loading="lazy" />
        </div>
        <ul className="space-y-3 text-[15px]">
          {[
            ["It can", "create and edit drafts, check them, publish on Midnight, duplicate, and count answers."],
            ["It can't", "read an answer or a claim, pause or close a form, seal a draw, or check anyone in."],
            ["You decide", "on a consent screen that names the app and your workspace; disconnect it any time."],
          ].map(([k, v]) => (
            <li key={k} className="rounded-xl border border-fd-border bg-fd-card p-4">
              <span className="font-medium">{k}</span> <span className="text-fd-muted-foreground">{v}</span>
            </li>
          ))}
          <li>
            <Link href={docs("/agents/connect")} className="inline-flex items-center gap-1.5 text-[15px] font-medium underline-offset-4 hover:underline">
              Connect your assistant <ArrowRight className="size-4" />
            </Link>
          </li>
        </ul>
      </div>
    </Section>
  )
}

function Midnight() {
  return (
    <div className="border-y border-fd-border bg-[var(--canvas)]">
      <Section
        kicker="Built on Midnight"
        title="Each form is its own contract. Each answer, a proof made in the person's browser."
        lead="Midnight runs contracts with private inputs proven in zero knowledge. Mitome uses it to make “passed the checks, and answered once” true for everyone, without the form's team or anyone on Midnight learning who answered."
      >
        <div className="grid gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-start">
          <Layers
            label="Only the middle row is on chain, and none of it says who answered or what they wrote."
            rows={[
              { name: "Their browser", parts: ["their secret", "the checker's pass", "the zero-knowledge proof", "the sealed answer"] },
              { name: "Midnight", accent: true, parts: ["rules hash", "open and close times", "paused or closed", "team keys", "receipts", "answer count"] },
              { name: "Mitome", parts: ["sealed answers", "the form's wording", "your workspace"] },
            ]}
          />
          <div>
            <Stats
              items={[
                { value: "≈12 s", label: "proof in the browser" },
                { value: "0.15 s", label: "Submit, proof ready" },
                { value: "0", label: "wallets or fees to answer" },
                { value: "1", label: "contract per form" },
              ]}
            />
            <p className="text-[13px] text-fd-muted-foreground">Measured on a local Midnight network, 2026-11-20 and 21.</p>
            <Link href={DOCS.midnight} className="mt-6 inline-flex items-center gap-1.5 text-[15px] font-medium underline-offset-4 hover:underline">
              How Mitome uses Midnight <ArrowRight className="size-4" />
            </Link>
          </div>
        </div>
      </Section>
    </div>
  )
}

const SEES = [
  ["The person", "Their own answers", "Their own"],
  ["Your team", "Every answer", "Only “passed”"],
  ["Mitome", "Sealed, can't open", "Whom its checker checked, briefly"],
  ["Anyone on Midnight", "Nothing", "That an answer was counted"],
]

function WhoSees() {
  return (
    <Section kicker="Who sees what" title="Exact, including what we don't hide." lead="Privacy claims are only useful when they're precise. The full table, with the trade-offs, is in the docs.">
      <div className="overflow-x-auto rounded-xl border border-fd-border">
        <table className="w-full min-w-[34rem] text-left text-[15px]">
          <thead className="bg-[var(--canvas)] text-[13px] text-fd-muted-foreground">
            <tr>
              <th className="px-5 py-3 font-medium">Who</th>
              <th className="px-5 py-3 font-medium">The answers</th>
              <th className="px-5 py-3 font-medium">Passport, email, account, wallet</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-fd-border">
            {SEES.map(([who, answers, ids]) => (
              <tr key={who}>
                <td className="px-5 py-3.5 font-medium">{who}</td>
                <td className="px-5 py-3.5 text-fd-muted-foreground">{answers}</td>
                <td className="px-5 py-3.5 text-fd-muted-foreground">{ids}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Link href={docs("/answering/who-sees-what")} className="mt-5 inline-flex items-center gap-1.5 text-[15px] font-medium underline-offset-4 hover:underline">
        Who sees what, in full <ArrowRight className="size-4" />
      </Link>
    </Section>
  )
}

function System() {
  return (
    <Section kicker="Architecture" title="How the pieces fit." lead="The person's browser proves and seals; Mitome's API pays and stores; its checker signs passes; the owner's browser opens answers and checks them against Midnight.">
      <Diagram name="system" alt="Mitome's system: the owner's and the person's browsers, Mitome's API and checker, ZKPassport on the person's phone, and Midnight" />
      <Link href={DOCS.build} className="inline-flex items-center gap-1.5 text-[15px] font-medium underline-offset-4 hover:underline">
        Architecture in the docs <ArrowRight className="size-4" />
      </Link>
    </Section>
  )
}

function Faq() {
  return (
    <Section kicker="Questions" title="Fair questions.">
      <div className="max-w-[48rem]">
        <Accordions type="single">
          <Accordion title="Do people need a wallet, crypto or an account to answer?">No. Their browser makes throwaway keys and the proof; Mitome pays the network fee. They open a link and answer, like any form.</Accordion>
          <Accordion title="Can Mitome read the answers?">No. Answers are encrypted in the person's browser to your team's keys, which are read from the form's contract on Midnight. Mitome stores them sealed. Your recovery key, which unlocks your keys on a new device, never reaches Mitome.</Accordion>
          <Accordion title="What does the passport check actually share?">Only what the form asks, as a yes: 18 or older, not from these countries, a unique real person, not on a sanctions list. The ZKPassport app reads the chip on the person's phone and proves those facts in zero knowledge; the document never leaves the phone.</Accordion>
          <Accordion title="Can someone answer twice?">Not on a form with checks: the contract refuses a second answer from the same passport, email, account or wallet, from any device. On a form without checks it's once per browser.</Accordion>
          <Accordion title="Is a draw really fair?">Winners are picked by the first Midnight block made a minute after entries close, which nobody can know in advance, by public rules. The result is sealed in the form's contract once, and anyone can rerun the draw from the public entries page.</Accordion>
          <Accordion title="Can an AI agent read the answers?">No. Agents work through Mitome's server, which holds answers sealed to your team's keys and can't open them. They build, check and publish forms; reading answers, closing forms and the door stay with you.</Accordion>
          <Accordion title="How do I know nobody changed the answers?">Every answer is signed by a one-time key recorded on Midnight. Your results page reads those receipts from Midnight directly and checks every stored answer against them.</Accordion>
          <Accordion title="Is it live?">Yes. Mitome runs on its own server: open the app, publish a form and answer it from your phone. The owner picks the network when a form is first published: Midnight Preview, Midnight's public test network, or Preprod, the last stop before mainnet. Contract addresses for both are in the docs. The screens on this site come from the same app on a local network.</Accordion>
        </Accordions>
      </div>
    </Section>
  )
}

function Closing() {
  return (
    <section className="border-t border-fd-border">
      <div className="mx-auto flex w-full max-w-[76rem] flex-col items-start gap-6 px-5 py-20 sm:px-8 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="flex items-center gap-2.5 text-[clamp(1.6rem,3vw,2.2rem)] font-semibold tracking-[-0.03em]">
            <Mark size={28} /> {SITE.motto}
          </p>
          <p className="mt-2 text-fd-muted-foreground">{SITE.tagline}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <a href={`${SITE.app}/sign-up`} className="inline-flex h-11 items-center gap-2 rounded-lg bg-fd-primary px-5 text-[15px] font-medium text-fd-primary-foreground transition-opacity hover:opacity-85">
            Try it now, no email <ArrowRight className="size-4" />
          </a>
          <Link href={DOCS.start} className="inline-flex h-11 items-center rounded-lg border border-fd-border px-5 text-[15px] font-medium transition-colors hover:border-[var(--border-strong)]">
            Read the docs
          </Link>
          <a href={SITE.repo} className="inline-flex h-11 items-center rounded-lg border border-fd-border px-5 text-[15px] font-medium transition-colors hover:border-[var(--border-strong)]">
            Source on GitHub
          </a>
        </div>
      </div>
      <footer className="border-t border-fd-border">
        <div className="mx-auto flex w-full max-w-[76rem] flex-wrap items-center gap-x-6 gap-y-2 px-5 py-6 text-[13px] text-fd-muted-foreground sm:px-8">
          <span className="flex items-center gap-2 font-medium text-fd-foreground">
            <Mark size={16} /> Mitome
          </span>
          <span className="flex items-center gap-1.5">
            Built on <MidnightMark size={13} /> Midnight
          </span>
          <span className="flex-1" />
          <Link href={DOCS.start} className="hover:text-fd-foreground">Docs</Link>
          <a href={docs("/llms.txt")} className="hover:text-fd-foreground">llms.txt</a>
          <a href={SITE.repo} className="hover:text-fd-foreground">GitHub</a>
          <span>Apache-2.0</span>
        </div>
      </footer>
    </section>
  )
}

export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <Hero />
      <Problem />
      <Journey />
      <Features />
      <FairEntry />
      <Agents />
      <Midnight />
      <WhoSees />
      <System />
      <Faq />
      <Closing />
    </main>
  )
}
