import { ArrowRight, Bot, BookOpen, MoonStar, Ticket, UserCheck, Wrench } from "lucide-react"
import Link from "next/link"
import type { ReactNode } from "react"
import { Diagram } from "@/components/diagram"
import { Tile } from "@/components/home/tile"
import { Mark, MidnightMark } from "@/components/mark"
import { SITE } from "@/lib/site"

/*
 * The docs' front page: the whole product in one screen, then every section with its key pages, real
 * screens from the demo workspace (captured by apps/docs/scripts), and the system diagram.
 */

const WIDE = "/shots/wide"
const PHONE = "/shots/phone"

const SECTIONS: { icon: ReactNode; title: string; line: string; href: string; pages: [string, string][] }[] = [
  {
    icon: <BookOpen className="size-5" />,
    title: "Guide",
    line: "Make forms, share them, read the answers.",
    href: "/guide",
    pages: [["Your first form", "/guide/quickstart"], ["Checks", "/guide/checks"], ["Results", "/guide/results"]],
  },
  {
    icon: <Ticket className="size-5" />,
    title: "Events and spots",
    line: "Hand out spots fairly, then let the right people in.",
    href: "/events",
    pages: [["Fair draws", "/events/draws"], ["Tickets", "/events/tickets"], ["Check-in", "/events/check-in"]],
  },
  {
    icon: <UserCheck className="size-5" />,
    title: "Answering",
    line: "What people see, prove and keep.",
    href: "/answering",
    pages: [["Proving a fact", "/answering/proving"], ["Receipts", "/answering/receipts"], ["Who sees what", "/answering/who-sees-what"]],
  },
  {
    icon: <Bot className="size-5" />,
    title: "AI agents",
    line: "Claude, ChatGPT or Cursor build forms, never read answers.",
    href: "/agents",
    pages: [["What they can do", "/agents"], ["Connect", "/agents/connect"], ["Every tool", "/agents/tools"]],
  },
  {
    icon: <MoonStar className="size-5" />,
    title: "Midnight",
    line: "Contracts, proofs, receipts and the fair draw.",
    href: "/midnight",
    pages: [["The contract", "/midnight/contract"], ["Proofs", "/midnight/proofs"], ["The fair draw", "/midnight/fair-draw"]],
  },
  {
    icon: <Wrench className="size-5" />,
    title: "Build",
    line: "Architecture, APIs and running it yourself.",
    href: "/build",
    pages: [["Encryption", "/build/encryption"], ["Webhooks", "/build/webhooks"], ["Self-host", "/build/self-host"]],
  },
]

export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="relative overflow-hidden border-b border-fd-border">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 [background-image:radial-gradient(circle_at_1px_1px,color-mix(in_oklab,var(--foreground)_13%,transparent)_1px,transparent_0)] [background-size:22px_22px] [mask-image:radial-gradient(70%_70%_at_20%_20%,black,transparent_80%)]"
        />
        <div className="relative mx-auto w-full max-w-[76rem] px-5 pt-14 pb-14 sm:px-8 md:pt-20 md:pb-16">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-fd-border bg-fd-background px-3 py-1 text-[13px] text-fd-muted-foreground">
            <Mark size={14} className="text-fd-foreground" /> Mitome docs
            <span aria-hidden className="h-3 w-px bg-fd-border" />
            on <MidnightMark size={13} /> Midnight
          </p>
          <h1 className="max-w-[48rem] text-[clamp(2.1rem,4.8vw,3.4rem)] leading-[1.04] font-semibold tracking-[-0.04em] text-balance">
            Private forms, fair spots and tickets, proven on Midnight.
          </h1>
          <p className="mt-5 max-w-[42rem] text-[17px] leading-relaxed text-pretty text-fd-muted-foreground">
            People prove facts instead of handing over their data, only your team can read the answers, and every entry,
            draw and ticket can be checked against Midnight. This is everything Mitome does, and how.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/guide/quickstart"
              className="inline-flex h-11 items-center gap-2 rounded-lg bg-fd-primary px-5 text-[15px] font-medium text-fd-primary-foreground transition-opacity hover:opacity-85"
            >
              Make your first form <ArrowRight className="size-4" />
            </Link>
            <Link
              href="/guide/try-it"
              className="inline-flex h-11 items-center rounded-lg border border-fd-border bg-fd-background px-5 text-[15px] font-medium transition-colors hover:border-[var(--border-strong)]"
            >
              Try it without an email
            </Link>
            <a href={SITE.app} className="inline-flex h-11 items-center px-2 text-[15px] font-medium text-fd-muted-foreground underline-offset-4 hover:text-fd-foreground hover:underline">
              Open Mitome
            </a>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[76rem] px-5 py-14 sm:px-8 md:py-16">
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {SECTIONS.map((s) => (
            <li key={s.href} className="group relative flex flex-col rounded-2xl border border-fd-border bg-fd-card p-5 transition-colors hover:border-[var(--border-strong)]">
              <span className="mb-4 flex size-9 items-center justify-center rounded-lg border border-fd-border bg-fd-background text-fd-muted-foreground">{s.icon}</span>
              <Link href={s.href} className="text-[17px] font-semibold tracking-[-0.02em] after:absolute after:inset-0">
                {s.title}
              </Link>
              <p className="mt-1 text-[14px] leading-relaxed text-fd-muted-foreground">{s.line}</p>
              <ul className="relative z-10 mt-4 flex flex-wrap gap-x-4 gap-y-1.5 border-t border-fd-border pt-3 text-[13px]">
                {s.pages.map(([label, href]) => (
                  <li key={href}>
                    <Link href={href} className="text-fd-muted-foreground underline-offset-4 hover:text-fd-foreground hover:underline">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>

      <section className="mx-auto w-full max-w-[76rem] px-5 pb-16 sm:px-8 md:pb-24">
        <div className="mb-8 max-w-[44rem]">
          <p className="mb-2 font-mono text-[12px] tracking-wide text-fd-muted-foreground uppercase">The whole product</p>
          <h2 className="text-[clamp(1.6rem,3vw,2.2rem)] leading-[1.1] font-semibold tracking-[-0.035em] text-balance">
            From the first question to the door.
          </h2>
        </div>
        <div className="grid gap-4 md:grid-cols-6">
          <Tile className="md:col-span-4" kind="wide" title="Checks, proven not typed" line="Age, country, a real person, identity, work email, accounts, tokens and wallet lists." href="/guide/checks" src={`${WIDE}/editor-check.webp`} alt="A Minimum age check in the editor" />
          <Tile className="md:col-span-2" kind="phone" title="An event people can trust" line="Date, place, calendar, reminders, a ticket." href="/events/event-details" src={`${PHONE}/event-welcome.webp`} alt="The Northwind supper club form on a phone with its cover, date, place and ticket line" />
          <Tile className="md:col-span-2" kind="phone" title="Tickets a copy can't use" line="Re-signed every 20 seconds in the guest's browser." href="/events/tickets" src={`${PHONE}/ticket.webp`} alt="A ticket on a phone: Admit two, a QR code with a live code bar" />
          <Tile className="md:col-span-4" kind="wide" title="Checked at the door" line="A phone's camera reads the ticket and checks it against Midnight." href="/events/check-in" src={`${WIDE}/door-scan.webp`} alt="Check-in on a desktop reading a ticket's QR code: Let them in" />
          <Tile className="md:col-span-3" kind="wide" title="A draw nobody can rig" line="A Midnight block picks the winners; anyone can rerun it." href="/events/draws" src={`${WIDE}/entries-draw-checked.webp`} alt="The public entries page after Run the check" />
          <Tile className="md:col-span-3" kind="wide" title="Results you can verify" line="Opened with your key, every answer checked against Midnight." href="/guide/results" src={`${WIDE}/results-summary.webp`} alt="The results summary with its verified on Midnight badge" />
          <Tile className="md:col-span-3" kind="wide" title="The guest list" line="Names from answers only your team can open; the door sees entry numbers." href="/events/check-in" src={`${WIDE}/results-guests.webp`} alt="Results, Guests view with who is checked in" />
          <Tile className="md:col-span-3" kind="wide" title="AI agents, without the answers" line="Claude, ChatGPT or Cursor build and publish forms for you." href="/agents" src={`${WIDE}/agent-consent.webp`} alt="The consent screen for an AI agent" />
        </div>
      </section>

      <section className="border-t border-fd-border bg-fd-card/40">
        <div className="mx-auto w-full max-w-[76rem] px-5 py-16 sm:px-8 md:py-20">
          <div className="mb-8 max-w-[44rem]">
            <p className="mb-2 font-mono text-[12px] tracking-wide text-fd-muted-foreground uppercase">How it's built</p>
            <h2 className="text-[clamp(1.6rem,3vw,2.2rem)] leading-[1.1] font-semibold tracking-[-0.035em] text-balance">
              Sealed in the browser, recorded on Midnight.
            </h2>
            <p className="mt-3 text-[16px] leading-relaxed text-fd-muted-foreground">
              Every part, and what crosses each line. More in <Link href="/build" className="underline underline-offset-4">Build</Link>.
            </p>
          </div>
          <Diagram name="system" alt="Mitome's parts: the owner's and the person's browsers, Mitome's API, checker, proof server and database, AI agents, and Midnight with one contract per form" />
        </div>
      </section>
    </main>
  )
}
