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

/** The demo film: on YouTube once uploaded (its id), 3:33, recorded live on Midnight Preview. */
export const FILM = {
  youtube: "YB6dJf89XMY",
  length: "3:33",
  recorded: "30 November 2026",
  chapters: [
    [0, "The ID a form should never need"],
    [18, "What Mitome is"],
    [28, "The problem: 70,000 ID photos"],
    [47, "Checking an age without the ID"],
    [65, "Let’s build one: an over-18 launch party"],
    [78, "The checks, and what the form learns"],
    [93, "The giveaway: a fair draw"],
    [102, "Publish: its own contract on Midnight"],
    [113, "The guest"],
    [126, "The passport scan, step by step"],
    [150, "The draw, checked by anyone"],
    [163, "The winners’ tickets"],
    [173, "Or just ask Claude"],
    [185, "The rest, and the docs"],
    [194, "Try it: scan the code"],
  ] as [number, string][],
} as const

/** The pitch deck: nine slides, as images and one PDF. */
export const DECK = {
  pdf: "/pitch/mitome-pitch.pdf",
  slides: [
    "Forms that check, without collecting",
    "Forms collect what they only need to check",
    "People prove facts. The form learns “passed”.",
    "Every form is its own contract on Midnight",
    "A whole form builder, with privacy built in",
    "Live on Midnight’s test networks today",
    "Hosts of oversubscribed events come first",
    "Honest limits, and what comes next",
    "Answer a real form in one minute",
  ],
} as const

/** Link previews: one size for every page. */
export const OG = { width: 1200, height: 630 } as const
