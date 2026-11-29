import type { BaseLayoutProps, LinkItemType } from "fumadocs-ui/layouts/shared"
import { Mark, MidnightMark } from "@/components/mark"
import { SITE } from "./site"

/** The one filled action in the bar: a real guest workspace, no sign-up (Tally, Luma). */
const openApp: LinkItemType = {
  type: "custom",
  secondary: true,
  children: (
    <span className="flex items-center gap-1">
      <a href={`${SITE.app}/sign-in`} className="inline-flex h-8 items-center rounded-lg px-3 text-[13px] font-medium whitespace-nowrap text-fd-muted-foreground transition-colors hover:text-fd-foreground">
        Sign in
      </a>
      <a
        href={`${SITE.app}/try`}
        className="inline-flex h-8 items-center rounded-lg bg-fd-primary px-3 text-[13px] font-medium whitespace-nowrap text-fd-primary-foreground transition-opacity hover:opacity-85"
      >
        Try it free
      </a>
    </span>
  ),
}

/** The bar on every page: Mitome's seal and name, "on Midnight", GitHub, and the app. */
export function baseOptions(): BaseLayoutProps {
  return {
    githubUrl: SITE.repo,
    nav: {
      title: (
        <span className="flex items-center gap-2.5">
          <Mark size={20} />
          <span className="text-[16px] font-semibold tracking-[-0.02em]">{SITE.name}</span>
          <span aria-hidden className="hidden h-4 w-px bg-fd-border sm:block" />
          <span className="hidden items-center gap-1.5 text-[12px] font-medium text-fd-muted-foreground sm:flex">
            on <MidnightMark size={14} className="text-[var(--midnight)]" /> Midnight
          </span>
        </span>
      ),
      url: "/",
    },
    links: [openApp],
  }
}

/** The home page's bar also names the docs' sections (inside the docs they're the tabs). */
export function homeOptions(): BaseLayoutProps {
  const base = baseOptions()
  return {
    ...base,
    links: [
      { text: "Try one", url: "/#demo" },
      { text: "Product", url: "/#product" },
      { text: "Docs", url: SITE.docs },
      openApp,
    ],
  }
}
