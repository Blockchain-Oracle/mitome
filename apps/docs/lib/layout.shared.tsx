import type { BaseLayoutProps, LinkItemType } from "fumadocs-ui/layouts/shared"
import { Mark, MidnightMark } from "@/components/mark"
import { DOCS, SITE } from "./site"

/** The one filled action in the bar, ink like the app's own primary buttons, with the film and the pitch beside it. */
const openApp: LinkItemType = {
  type: "custom",
  secondary: true,
  children: (
    <span className="flex items-center gap-1">
      <a href={`${SITE.home}/demo`} className="hidden h-8 items-center rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap text-fd-muted-foreground transition-colors hover:text-fd-foreground xl:inline-flex">
        Demo
      </a>
      <a href={`${SITE.home}/pitch`} className="hidden h-8 items-center rounded-md px-2.5 text-[13px] font-medium whitespace-nowrap text-fd-muted-foreground transition-colors hover:text-fd-foreground xl:inline-flex">
        Pitch
      </a>
      <a
        href={SITE.app}
        className="inline-flex h-8 items-center rounded-md bg-fd-primary px-3 text-[13px] font-medium whitespace-nowrap text-fd-primary-foreground transition-opacity hover:opacity-85"
      >
        Open Mitome
      </a>
    </span>
  ),
}

/** On phones the bar folds into a menu: the film and the pitch live there. */
const menuOnly: LinkItemType[] = [
  { text: "Demo", url: `${SITE.home}/demo`, on: "menu", external: true },
  { text: "Pitch", url: `${SITE.home}/pitch`, on: "menu", external: true },
]

/** The bar on every page: Mitome's seal and name, "on Midnight", GitHub, and the app. */
export function baseOptions(): BaseLayoutProps {
  return {
    githubUrl: SITE.repo,
    nav: {
      title: (
        <span className="flex items-center gap-2.5">
          <Mark size={20} />
          <span className="text-[16px] font-semibold tracking-[-0.02em]">{SITE.name}</span>
          {/* From 1280 px: below that the six section links need the room (the home's hero says "on Midnight" too). */}
          <span aria-hidden className="hidden h-4 w-px bg-fd-border xl:block" />
          <span className="hidden items-center gap-1.5 text-[12px] font-medium text-fd-muted-foreground xl:flex">
            on <MidnightMark size={14} /> Midnight
          </span>
        </span>
      ),
      url: "/",
    },
    links: [...menuOnly, openApp],
  }
}

/** The home page's bar also names the docs' sections (inside the docs they're the tabs). */
export function homeOptions(): BaseLayoutProps {
  const base = baseOptions()
  return {
    ...base,
    links: [
      { text: "Guide", url: DOCS.start, active: "nested-url" },
      { text: "Events", url: "/events", active: "nested-url" },
      { text: "Answering", url: DOCS.answering, active: "nested-url" },
      { text: "AI agents", url: "/agents", active: "nested-url" },
      { text: "Midnight", url: DOCS.midnight, active: "nested-url" },
      { text: "Build", url: DOCS.build, active: "nested-url" },
      ...menuOnly,
      openApp,
    ],
  }
}
