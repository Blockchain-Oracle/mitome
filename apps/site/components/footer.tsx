import { Mark, MidnightMark } from "@/components/mark"
import { SITE, docs } from "@/lib/site"

/** The footer on every page of the site. */
export function Footer() {
  return (
    <footer className="border-t border-fd-border">
      <div className="mx-auto flex max-w-[72rem] flex-col gap-6 px-5 py-10 sm:px-8">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-[14px] text-fd-muted-foreground">
          <a href="/" className="mr-2 flex items-center gap-2 font-semibold text-fd-foreground">
            <Mark size={18} /> {SITE.name}
          </a>
          <a href="/demo" className="hover:text-fd-foreground">Demo</a>
          <a href="/pitch" className="hover:text-fd-foreground">Pitch</a>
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
