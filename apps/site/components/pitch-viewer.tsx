"use client"

import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react"
import { useCallback, useEffect, useRef, useState } from "react"
import { DECK } from "@/lib/site"

const N = DECK.slides.length
const src = (i: number) => `/pitch/slide-${i + 1}.webp`

/** The deck, one slide at a time: arrows, the keyboard (← →), thumbnails, and full screen. */
export function PitchViewer() {
  const [i, setI] = useState(0)
  const stage = useRef<HTMLDivElement>(null)
  const go = useCallback((d: number) => setI((x) => Math.min(N - 1, Math.max(0, x + d))), [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); go(1) }
      if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(-1) }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [go])

  const btn = "flex size-10 items-center justify-center rounded-full border border-fd-border bg-fd-background/90 backdrop-blur transition-colors hover:border-[var(--border-strong)] disabled:opacity-30"

  return (
    <div>
      <div ref={stage} className="group relative overflow-hidden rounded-2xl border border-fd-border bg-fd-background shadow-window [&:fullscreen]:flex [&:fullscreen]:items-center [&:fullscreen]:rounded-none [&:fullscreen]:border-0 [&:fullscreen]:bg-black">
        {/* biome-ignore lint/performance/noImgElement: a static export; the slides are pre-sized */}
        <img src={src(i)} alt={`Slide ${i + 1} of ${N}: ${DECK.slides[i]}`} className="block aspect-video h-auto w-full select-none" draggable={false} />
        {/* the slide's halves are buttons too: tap the right side for next, the left for back */}
        <button type="button" aria-label="Previous slide" onClick={() => go(-1)} className="absolute inset-y-0 left-0 w-1/3 cursor-w-resize" />
        <button type="button" aria-label="Next slide" onClick={() => go(1)} className="absolute inset-y-0 right-0 w-2/3 cursor-e-resize" />
        <button type="button" aria-label="Full screen" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen())} className={`absolute top-3 right-3 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 ${btn}`}>
          <Maximize2 className="size-4" />
        </button>
      </div>

      <div className="mt-4 flex items-center justify-between gap-4">
        <button type="button" aria-label="Previous slide" onClick={() => go(-1)} disabled={i === 0} className={btn}>
          <ChevronLeft className="size-4" />
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-[14px] text-fd-muted-foreground">
          <span className="font-mono text-fd-foreground">{i + 1}</span> / {N} · {DECK.slides[i]}
        </p>
        <button type="button" aria-label="Next slide" onClick={() => go(1)} disabled={i === N - 1} className={btn}>
          <ChevronRight className="size-4" />
        </button>
      </div>

      <ol className="mt-5 grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-9">
        {DECK.slides.map((title, k) => (
          <li key={title}>
            <button
              type="button"
              onClick={() => setI(k)}
              aria-label={`Slide ${k + 1}: ${title}`}
              aria-current={k === i ? "true" : undefined}
              className={`block w-full overflow-hidden rounded-lg border transition ${k === i ? "border-[var(--seal)] ring-2 ring-[color-mix(in_oklab,var(--seal)_30%,transparent)]" : "border-fd-border opacity-70 hover:opacity-100"}`}
            >
              {/* biome-ignore lint/performance/noImgElement: a static export; the slides are pre-sized */}
              <img src={src(k)} alt="" className="block aspect-video h-auto w-full" loading="lazy" />
            </button>
          </li>
        ))}
      </ol>
    </div>
  )
}
