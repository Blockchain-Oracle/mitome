import type { ReactNode } from "react"
import { APP_HOST } from "@/lib/site"

/*
 * Real screens from the app, always as full desktop captures in a browser window. (Phone frames
 * were dropped on 2026-11-30: they read as mock-ups.)
 */

export function Phone({
  src,
  alt,
  caption,
}: {
  src: string
  alt: string
  caption?: ReactNode
  /** Kept so older pages still compile; every capture is now a full desktop screen. */
  eager?: boolean
  ratio?: string
  className?: string
}) {
  // No phone mock-ups (Abu, 2026-11-30): the same screen, captured on a laptop, in a browser window.
  return <Shot src={src.replace("/shots/phone/", "/shots/wide/")} alt={alt.replace(/^Phone: /, "")} caption={caption} />
}

/** Several screens of one flow, one under the other at full width. */
export function Phones({ children }: { children: ReactNode }) {
  return <div className="not-prose my-8 grid gap-2">{children}</div>
}

/** A wide capture of the app (desktop), framed like a browser window with its address. */
export function Shot({ src, alt, caption, url = APP_HOST }: { src: string; alt: string; caption?: ReactNode; url?: string }) {
  return (
    <figure className="not-prose my-8">
      <div className="overflow-hidden rounded-xl border border-fd-border bg-fd-background shadow-window">
        <div className="flex h-8 items-center gap-1.5 border-b border-fd-border bg-[var(--canvas)] px-3">
          <span className="size-2.5 rounded-full bg-fd-border" />
          <span className="size-2.5 rounded-full bg-fd-border" />
          <span className="size-2.5 rounded-full bg-fd-border" />
          <span className="mx-auto truncate rounded-md bg-fd-background px-3 py-0.5 font-mono text-[11px] text-fd-muted-foreground ring-1 ring-fd-border">{url}</span>
        </div>
        {/* biome-ignore lint/performance/noImgElement: a static export; the file is pre-sized */}
        <img src={src} alt={alt} loading="lazy" decoding="async" className="block h-auto w-full" />
      </div>
      {caption ? <figcaption className="mt-3 text-center text-[13px] text-fd-muted-foreground">{caption}</figcaption> : null}
    </figure>
  )
}
