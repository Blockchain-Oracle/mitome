"use client"

import { Play } from "lucide-react"
import { useRef, useState } from "react"
import { FILM } from "@/lib/site"

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`

/**
 * The demo film with its chapters beside it. A chapter jumps the embedded player there (YouTube's iframe API,
 * by postMessage), so a judge can go straight to the part they care about.
 */
export function DemoPlayer() {
  const frame = useRef<HTMLIFrameElement>(null)
  const [at, setAt] = useState<number | null>(null)
  const id = FILM.youtube

  const jump = (s: number) => {
    setAt(s)
    const w = frame.current?.contentWindow
    if (!w) return
    const send = (func: string, args: unknown[] = []) => w.postMessage(JSON.stringify({ event: "command", func, args }), "*")
    send("seekTo", [s, true])
    send("playVideo")
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="overflow-hidden rounded-2xl border border-fd-border bg-black shadow-window">
        <div className="relative aspect-video w-full">
          {id ? (
            <iframe
              ref={frame}
              title="Mitome demo: forms that check, without collecting"
              src={`https://www.youtube-nocookie.com/embed/${id}?enablejsapi=1&rel=0&modestbranding=1&playsinline=1`}
              className="absolute inset-0 h-full w-full"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          ) : (
            // biome-ignore lint/performance/noImgElement: a static export; the file is pre-sized
            <img src="/demo/thumbnail.jpg" alt="Mitome demo: prove you’re 18+, no ID photo" className="absolute inset-0 h-full w-full object-cover" />
          )}
        </div>
      </div>

      {/* on wide screens the list takes the video's height (it adds none of its own) and scrolls inside it */}
      <div className="relative h-[22rem] self-stretch lg:h-auto">
      <div className="absolute inset-0 flex flex-col rounded-2xl border border-fd-border bg-fd-card">
        <p className="flex items-center justify-between border-b border-fd-border px-4 py-3 text-[13px] font-medium text-fd-muted-foreground">
          <span>Chapters</span>
          <span className="font-mono text-[12px]">{FILM.length}</span>
        </p>
        <ol className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {FILM.chapters.map(([s, title]) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => jump(s)}
                disabled={!id}
                className={`group flex w-full items-baseline gap-3 rounded-lg px-2.5 py-2 text-left transition-colors disabled:cursor-default ${at === s ? "bg-fd-muted" : "hover:bg-fd-muted/70"}`}
              >
                <span className={`w-9 shrink-0 font-mono text-[12px] ${at === s ? "text-[var(--seal)]" : "text-fd-muted-foreground"}`}>{clock(s)}</span>
                <span className="text-[14px] leading-snug">{title}</span>
                {at === s ? <Play className="ml-auto size-3 shrink-0 self-center fill-current text-[var(--seal)]" /> : null}
              </button>
            </li>
          ))}
        </ol>
      </div>
      </div>
    </div>
  )
}
