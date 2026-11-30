import type { Metadata } from "next"
import { Download, Play } from "lucide-react"
import { Footer } from "@/components/footer"
import { PitchViewer } from "@/components/pitch-viewer"
import { DECK } from "@/lib/site"

export const metadata: Metadata = {
  title: "Pitch",
  description: "Mitome's pitch in nine slides: the problem, the idea, how every form is its own contract on Midnight, the product, proof it's live, the first buyers, and what comes next.",
}

export default function PitchPage() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[420px] [background-image:var(--wash)]" />
        <div className="relative mx-auto flex w-full max-w-[72rem] flex-wrap items-end justify-between gap-6 px-5 pt-16 pb-8 sm:px-8 sm:pt-20">
          <div>
            <p className="inline-flex rounded-full border border-fd-border bg-fd-background/80 px-3.5 py-1.5 text-[13px] text-fd-muted-foreground backdrop-blur">
              Pitch · {DECK.slides.length} slides · Midnight Buildathon, Wave 3
            </p>
            <h1 className="mt-6 text-[clamp(2.2rem,5.4vw,3.6rem)] leading-[1.04] font-semibold tracking-[-0.045em]">
              The pitch, <span className="text-fd-muted-foreground">in nine slides.</span>
            </h1>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href="/demo" className="inline-flex h-11 items-center gap-2 rounded-xl bg-fd-primary px-5 text-[15px] font-medium text-fd-primary-foreground transition-opacity hover:opacity-85">
              <Play className="size-4 fill-current" /> Watch the demo
            </a>
            <a href={DECK.pdf} download className="inline-flex h-11 items-center gap-2 rounded-xl border border-fd-border bg-fd-background px-5 text-[15px] font-medium transition-colors hover:border-[var(--border-strong)]">
              <Download className="size-4" /> PDF
            </a>
          </div>
        </div>
      </section>

      <section className="mx-auto w-full max-w-[72rem] px-5 pb-24 sm:px-8">
        <PitchViewer />
        <p className="mt-6 text-center text-[13px] text-fd-muted-foreground">← → to move between slides · click the slide for the next one</p>
      </section>

      <Footer />
    </main>
  )
}
