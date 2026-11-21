/** The site's own constants: where things live, and the words used everywhere. */

export const SITE = {
  name: "Mitome",
  title: "Mitome",
  /** 認め: the small personal seal used in Japan to approve a document without signing your full name. */
  meaning: "the small seal that approves without a signature",
  motto: "Forms that check, without collecting.",
  tagline: "Forms where people prove facts instead of handing over their data.",
  description:
    "Age, country, a real person, identity, work email, accounts or tokens: checked once, then proven to Midnight with a zero-knowledge proof made in each person's own browser. No wallet to answer, and only your team can read the answers.",
  url: "https://mitome.io",
  app: "https://app.mitome.io",
  repo: "https://github.com/Blockchain-Oracle/mitome",
  midnight: "https://midnight.network",
  zkpassport: "https://zkpassport.id",
} as const

/** Where the docs start, and the first page of each section (the top tabs). */
export const DOCS = {
  base: "/docs",
  start: "/docs/guide",
  answering: "/docs/answering",
  midnight: "/docs/midnight",
  build: "/docs/build",
} as const

/** Link previews: one size for every page. */
export const OG = { width: 1200, height: 630 } as const
