/** The site's own constants: where things live, and the words used everywhere. */

export const SITE = {
  name: "Mitome",
  title: "Mitome",
  /** 認め: the small personal seal used in Japan to approve a document without signing your full name. */
  meaning: "the small seal that approves without a signature",
  motto: "Forms that check, without collecting.",
  /** The headline: the whole product, with Midnight as its engine. */
  tagline: "Private forms, fair spots and tickets, proven on Midnight.",
  /** The subheadline: how it works, in one sentence. */
  description:
    "People prove facts instead of handing over their data, with a zero-knowledge proof made in their own browser; only your team reads the answers.",
  // Mitome runs on its server's own addresses until it has a domain of its own.
  url: process.env.NEXT_PUBLIC_SITE_URL ?? "https://mitome.84.46.247.92.sslip.io",
  app: process.env.NEXT_PUBLIC_APP_URL ?? "https://app.mitome.84.46.247.92.sslip.io",
  /** The docs, on their own address. */
  docs: process.env.NEXT_PUBLIC_DOCS_URL ?? "https://docs.mitome.84.46.247.92.sslip.io",
  repo: "https://github.com/Blockchain-Oracle/mitome",
  midnight: "https://midnight.network",
  zkpassport: "https://zkpassport.id",
} as const

/** The app's host name, as a browser shows it. */
export const APP_HOST = new URL(SITE.app).host

/** A page in the docs, by its path there ("/guide/checks"). */
export const docs = (path = "/guide") => `${SITE.docs}${path}`

/** The first page of each docs section. */
export const DOCS = {
  start: docs("/guide"),
  answering: docs("/answering"),
  midnight: docs("/midnight"),
  build: docs("/build"),
} as const

/** Link previews: one size for every page. */
export const OG = { width: 1200, height: 630 } as const
