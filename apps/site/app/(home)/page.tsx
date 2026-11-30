import { Accordion, Accordions } from "fumadocs-ui/components/accordion"
import { ArrowRight, ArrowUpRight, Bot, Dices, EyeOff, ListChecks, ShieldCheck, Ticket } from "lucide-react"
import { LogoCloud } from "@/components/logo-cloud"
import { Mark, MidnightMark } from "@/components/mark"
import { BRANDS } from "@/lib/brands"
import { SITE, docs } from "@/lib/site"

/*
 * The front page, after Luma and Tally: one centred promise and one button that starts a real
 * workspace with no sign-up, then a real form to answer right here (Youform's "try one"), six
 * one-line tiles, who sees what, a few questions, one last call. A line per idea.
 */

const TRY = `${SITE.app}/try`
/** A live form on Midnight Preview, answerable from this page (set at build time). */
const DEMO = process.env.NEXT_PUBLIC_DEMO_FORM

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[520px] [background-image:var(--wash)]" />
      <div className="relative mx-auto flex max-w-[52rem] flex-col items-center px-5 pt-20 pb-14 text-center sm:pt-24">
        <a
          href={SITE.midnight}
          target="_blank"
          rel="noreferrer"
          className="mb-8 inline-flex items-center gap-2 rounded-full border border-fd-border bg-fd-background/80 px-3.5 py-1.5 text-[13px] text-fd-muted-foreground backdrop-blur transition-colors hover:text-fd-foreground"
        >
          Built on <MidnightMark size={15} className="text-[var(--midnight)]" /> <span className="font-medium text-fd-foreground">Midnight</span>
        </a>
        <h1 className="text-[clamp(2.6rem,7vw,4.6rem)] leading-[1.02] font-semibold tracking-[-0.045em] text-balance">
          Forms that check, <span className="text-fd-muted-foreground">without collecting.</span>
        </h1>
        <p className="mt-6 max-w-[36rem] text-[18px] leading-relaxed text-pretty text-fd-muted-foreground">
          People prove they’re over 18, a real person or on your list with a zero-knowledge proof on their own phone. You get the yes. Never the passport.
        </p>
        <div className="mt-9 flex flex-wrap items-center justify-center gap-3">
          <a href={TRY} className="inline-flex h-12 items-center gap-2 rounded-xl bg-fd-primary px-6 text-[15px] font-medium text-fd-primary-foreground transition-opacity hover:opacity-85">
            Try it free <ArrowRight className="size-4" />
          </a>
          <a href="#demo" className="inline-flex h-12 items-center rounded-xl border border-fd-border bg-fd-background px-6 text-[15px] font-medium transition-colors hover:border-[var(--border-strong)]">
            Answer a real one
          </a>
        </div>
        <p className="mt-4 text-[13px] text-fd-muted-foreground">No sign-up · No wallet · Live on Midnight Preview</p>
      </div>
      {/* The real product under the promise (Tally's pattern): a form's Overview, in the reader's theme. */}
      <div className="relative mx-auto w-full max-w-[72rem] px-5 pb-20 sm:px-8">
        <div className="overflow-hidden rounded-2xl border border-fd-border bg-fd-background shadow-window">
          {/* biome-ignore lint/performance/noImgElement: a static export; the files are pre-sized */}
          <img src="/shots/wide/hero-light.webp" alt="Mitome: a form's Overview with its event page, link, and the contract that checks every entry on Midnight" className="block h-auto w-full dark:hidden" />
          {/* biome-ignore lint/performance/noImgElement: a static export; the files are pre-sized */}
          <img src="/shots/wide/hero-dark.webp" alt="" aria-hidden className="hidden h-auto w-full dark:block" />
        </div>
      </div>
    </section>
  )
}

function Demo() {
  return (
    <section id="demo" className="mx-auto w-full max-w-[72rem] scroll-mt-20 px-5 pb-24 sm:px-8">
      <div className="grid items-center gap-10 lg:grid-cols-[1.25fr_1fr]">
        <div className="overflow-hidden rounded-2xl border border-fd-border bg-fd-background shadow-window">
          <div className="flex h-9 items-center gap-1.5 border-b border-fd-border bg-[var(--canvas)] px-3.5">
            <span className="size-2.5 rounded-full bg-fd-border" />
            <span className="size-2.5 rounded-full bg-fd-border" />
            <span className="size-2.5 rounded-full bg-fd-border" />
            <span className="ml-3 truncate font-mono text-[11px] text-fd-muted-foreground">{new URL(SITE.app).host}/f/{DEMO ?? "…"}</span>
          </div>
          {DEMO ? (
            <iframe title="A live Mitome form on Midnight Preview" src={`${SITE.app}/embed/${DEMO}`} className="block h-[560px] w-full" allow="camera; clipboard-write" />
          ) : (
            // biome-ignore lint/performance/noImgElement: a static export; the file is pre-sized
            <img src="/shots/wide/demo-form.webp" alt="A Mitome event form: the cover, date and place, and a Registration card with spots left and Get a seat" className="block h-auto w-full" />
          )}
        </div>
        <div>
          <h2 className="text-[clamp(1.8rem,3.4vw,2.4rem)] leading-[1.1] font-semibold tracking-[-0.035em] text-balance">Try one. Watch the proof happen.</h2>
          <p className="mt-4 text-[16px] leading-relaxed text-fd-muted-foreground">This form is live on Midnight Preview. Answer it here or {DEMO ? <a href={`${SITE.app}/f/${DEMO}`} className="underline underline-offset-4">in a new tab</a> : "in the app"}.</p>
          <ol className="mt-8 space-y-5">
            {[
              ["Prove", "Your phone or browser proves the fact. The document never leaves it."],
              ["Seal", "Your answers are locked to the form team’s keys before they leave."],
              ["Record", "Midnight checks the proof and counts you once. Mitome pays the fee."],
            ].map(([title, line], i) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-fd-border font-mono text-[12px] text-fd-muted-foreground">{i + 1}</span>
                <span>
                  <span className="block text-[16px] font-medium">{title}</span>
                  <span className="block text-[15px] text-fd-muted-foreground">{line}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}

const TILES = [
  { icon: ShieldCheck, title: "Checks, not uploads", line: "Over 18, country, real person, work email, token holder.", href: docs("/guide/checks") },
  { icon: ListChecks, title: "Feels like a normal form", line: "One question at a time, on any phone. No wallet to answer.", href: docs("/answering") },
  { icon: Dices, title: "Draws nobody can rig", line: "A future Midnight block picks the winners. Anyone can rerun it.", href: docs("/events") },
  { icon: Ticket, title: "Tickets a screenshot can’t use", line: "The QR re-signs every 20 seconds. Scan at the door from any phone.", href: docs("/events") },
  { icon: EyeOff, title: "Only your team reads answers", line: "Sealed in the browser to your keys. Mitome can’t open them.", href: docs("/midnight") },
  { icon: Bot, title: "Ask Claude for a form", line: "Build and publish from your AI. It never sees an answer.", href: docs("/agents") },
]

function Tiles() {
  return (
    <section id="product" className="mx-auto w-full max-w-[72rem] scroll-mt-20 px-5 pb-24 sm:px-8">
      <h2 className="mb-10 max-w-[34rem] text-[clamp(1.8rem,3.4vw,2.4rem)] leading-[1.1] font-semibold tracking-[-0.035em] text-balance">
        A form builder first. The privacy is built in.
      </h2>
      <div className="grid gap-px overflow-hidden rounded-2xl border border-fd-border bg-fd-border sm:grid-cols-2 lg:grid-cols-3">
        {TILES.map((t) => (
          <a key={t.title} href={t.href} className="group flex flex-col gap-3 bg-fd-background p-7 transition-colors hover:bg-[var(--canvas)]">
            <t.icon className="size-5 text-fd-muted-foreground transition-colors group-hover:text-fd-foreground" />
            <span className="text-[17px] font-semibold tracking-[-0.02em]">{t.title}</span>
            <span className="text-[15px] leading-snug text-fd-muted-foreground">{t.line}</span>
          </a>
        ))}
      </div>
    </section>
  )
}

function WhoSees() {
  const cols = [
    { who: "The person", sees: "Their own answers", note: "Proves facts on their own device" },
    { who: "Your team", sees: "Every answer, and “passed”", note: "Never the passport, email or wallet" },
    { who: "Midnight", sees: "That one proof was counted", note: "Not who, not what they wrote", midnight: true },
  ]
  return (
    <section id="midnight" className="mx-auto w-full max-w-[72rem] scroll-mt-20 px-5 pb-24 sm:px-8">
      <h2 className="mb-10 max-w-[36rem] text-[clamp(1.8rem,3.4vw,2.4rem)] leading-[1.1] font-semibold tracking-[-0.035em] text-balance">Who sees what. Exactly.</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {cols.map((c) => (
          <div key={c.who} className={`rounded-2xl border p-6 ${c.midnight ? "border-[color-mix(in_oklab,var(--midnight)_35%,transparent)] bg-[var(--midnight-soft)]" : "border-fd-border bg-fd-card"}`}>
            <p className="flex items-center gap-2 text-[13px] font-medium text-fd-muted-foreground">
              {c.midnight ? <MidnightMark size={15} className="text-[var(--midnight)]" /> : null}
              {c.who}
            </p>
            <p className="mt-3 text-[19px] leading-snug font-semibold tracking-[-0.02em]">{c.sees}</p>
            <p className="mt-2 text-[14px] text-fd-muted-foreground">{c.note}</p>
          </div>
        ))}
      </div>
      <a href={docs("/midnight")} className="mt-6 inline-flex items-center gap-1 text-[14px] font-medium text-fd-muted-foreground hover:text-fd-foreground">
        How Mitome uses Midnight <ArrowUpRight className="size-3.5" />
      </a>
    </section>
  )
}

function Faq() {
  return (
    <section id="faq" className="mx-auto w-full max-w-[46rem] scroll-mt-20 px-5 pb-24 sm:px-8">
      <h2 className="mb-8 text-center text-[clamp(1.8rem,3.4vw,2.4rem)] leading-[1.1] font-semibold tracking-[-0.035em]">Questions</h2>
      <Accordions type="single">
        <Accordion title="Do people need a wallet, crypto or an account to answer?">No. Their browser makes the proof and Mitome pays the network fee. They open a link and answer, like any form.</Accordion>
        <Accordion title="Can Mitome read the answers?">No. Answers are encrypted in the person’s browser to your team’s keys. Mitome only stores them sealed.</Accordion>
        <Accordion title="What does the passport check share?">Only the yes the form asks for: 18 or older, from an allowed country, one real person. The document never leaves the phone.</Accordion>
        <Accordion title="Can someone answer twice?">Not on a form with checks. The form’s contract on Midnight refuses a second entry from the same person, on any device.</Accordion>
        <Accordion title="Is a draw really fair?">Winners come from a Midnight block nobody can know in advance. The result is sealed in the contract, and anyone can rerun the draw.</Accordion>
      </Accordions>
    </section>
  )
}

function Closing() {
  return (
    <section className="relative overflow-hidden border-t border-fd-border">
      <div className="mx-auto flex max-w-[48rem] flex-col items-center px-5 py-24 text-center">
        <h2 className="text-[clamp(2rem,4.6vw,3.2rem)] leading-[1.05] font-semibold tracking-[-0.04em] text-balance">
          Your next sign-up, <span className="text-fd-muted-foreground">without the passport photos.</span>
        </h2>
        <div className="mt-9 flex flex-wrap justify-center gap-3">
          <a href={TRY} className="inline-flex h-12 items-center gap-2 rounded-xl bg-fd-primary px-6 text-[15px] font-medium text-fd-primary-foreground transition-opacity hover:opacity-85">
            Try it free <ArrowRight className="size-4" />
          </a>
          <a href={SITE.docs} className="inline-flex h-12 items-center rounded-xl border border-fd-border bg-fd-background px-6 text-[15px] font-medium transition-colors hover:border-[var(--border-strong)]">
            Read the docs
          </a>
        </div>
      </div>
    </section>
  )
}

function Footer() {
  return (
    <footer className="border-t border-fd-border">
      <div className="mx-auto flex max-w-[72rem] flex-col gap-6 px-5 py-10 sm:px-8">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-[14px] text-fd-muted-foreground">
          <a href="/" className="mr-2 flex items-center gap-2 font-semibold text-fd-foreground">
            <Mark size={18} /> {SITE.name}
          </a>
          <a href={SITE.app} className="hover:text-fd-foreground">App</a>
          <a href={SITE.docs} className="hover:text-fd-foreground">Docs</a>
          <a href={docs("/agents")} className="hover:text-fd-foreground">AI agents</a>
          <a href={`${SITE.docs}/llms.txt`} className="hover:text-fd-foreground">llms.txt</a>
          <a href={SITE.repo} className="hover:text-fd-foreground">GitHub</a>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-fd-border pt-6 text-[13px] text-fd-muted-foreground">
          <span>Apache-2.0 · Answers sealed in the browser, recorded on Midnight</span>
          <a href={SITE.midnight} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-fd-foreground">
            Built on <MidnightMark size={14} className="text-[var(--midnight)]" /> Midnight
          </a>
        </div>
      </div>
    </footer>
  )
}

export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <Hero />
      <div className="mx-auto mb-20 w-full max-w-[60rem] px-5">
        <LogoCloud brands={BRANDS} />
      </div>
      <Demo />
      <Tiles />
      <WhoSees />
      <Faq />
      <Closing />
      <Footer />
    </main>
  )
}
