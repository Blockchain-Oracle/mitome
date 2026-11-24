import { ogImage } from "@/lib/og"
import { SITE } from "@/lib/site"

export const revalidate = false

/** The home page's link preview: the motto and the descriptive line. */
export async function GET() {
  return ogImage({ kicker: SITE.motto, title: SITE.tagline })
}
