import type { Metadata } from "next"
import { ArrowRight, ArrowUpRight, Dices, FileText, PenLine, Presentation } from "lucide-react"
import { DemoPlayer } from "@/components/demo-player"
import { Footer } from "@/components/footer"
import { MidnightMark } from "@/components/mark"
import { FILM, SITE } from "@/lib/site"

export const metadata: Metadata = {
  title: "Demo",
  description: "Mitome in three and a half minutes: an over-18 launch party built live on Midnight, a guest proving their age with a passport, a fair draw, tickets, and Claude building a form.",
}

/** What to do after watching: the same things, for real. */
const NEXT = [
  { icon: PenLine, title: "Answer a real form", line: "One minute, in this browser. Watch the proof happen.", href: "/#demo" },
  { icon: ArrowRight, title: "Build your own", line: "A guest workspace in one click. No email, no wallet.", href: `${SITE.app}/try` },
  { icon: Dices, title: "Rerun a real draw", line: "Picked by Midnight block #252,859. Check it yourself.", href: `${SITE.app}/f/ze7w9mw1/entries` },
]

export default function DemoPage() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[420px] [background-image:var(--wash)]" />
        <div className="relative mx-auto w-full max-w-[72rem] px-5 pt-16 pb-6 sm:px-8 sm:pt-20">
          <p className="inline-flex items-center gap-1.5 rounded-full border border-fd-border bg-fd-background/80 px-3.5 py-1.5 text-[12px] whitespace-nowrap text-fd-muted-foreground backdrop-blur sm:gap-2 sm:text-[13px]">
            Demo · {FILM.length} · <span className="hidden sm:inline">recorded live on</span><span className="sm:hidden">on</span> <MidnightMark size={14} className="text-[var(--midnight)]" /> <span className="font-medium text-fd-foreground">Midnight Preview</span>
          </p>
          <h1 className="mt-6 max-w-[44rem] text-[clamp(2.2rem,5.4vw,3.6rem)] leading-[1.04] font-semibold tracking-[-0.045em] text-balance">
            A form that gets the yes, <span className="text-fd-muted-foreground">and never sees the ID.</span>
          </h1>
          <p className="mt-5 max-w-[40rem] text-[17px] leading-relaxed text-pretty text-fd-muted-foreground">
            An over-18 launch party, built start to finish: the age check, a guest proving it with their passport, a fair draw, the tickets, and Claude building one too.
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[72rem] px-5 pb-20 sm:px-8">
        <DemoPlayer />
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-2 text-[14px] font-medium text-fd-muted-foreground">
          <a href="/pitch" className="inline-flex items-center gap-1.5 hover:text-fd-foreground"><Presentation className="size-4" /> The pitch deck</a>
          <a href={SITE.docs} className="inline-flex items-center gap-1.5 hover:text-fd-foreground"><FileText className="size-4" /> The docs</a>
          <a href={SITE.repo} className="inline-flex items-center gap-1.5 hover:text-fd-foreground">The code <ArrowUpRight className="size-3.5" /></a>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[72rem] px-5 pb-24 sm:px-8">
        <h2 className="mb-8 text-[clamp(1.6rem,3vw,2.1rem)] leading-[1.1] font-semibold tracking-[-0.035em]">Now try it yourself.</h2>
        <div className="grid gap-px overflow-hidden rounded-2xl border border-fd-border bg-fd-border md:grid-cols-3">
          {NEXT.map((n) => (
            <a key={n.title} href={n.href} className="group flex flex-col gap-3 bg-fd-background p-7 transition-colors hover:bg-[var(--canvas)]">
              <n.icon className="size-5 text-fd-muted-foreground transition-colors group-hover:text-fd-foreground" />
              <span className="text-[17px] font-semibold tracking-[-0.02em]">{n.title}</span>
              <span className="text-[15px] leading-snug text-fd-muted-foreground">{n.line}</span>
            </a>
          ))}
        </div>
      </section>

      <Footer />
    </main>
  )
}
