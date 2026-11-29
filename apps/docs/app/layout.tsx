import type { Metadata, Viewport } from "next"
import { Inter, Geist_Mono } from "next/font/google"
import { Provider } from "@/components/provider"
import { OG, SITE } from "@/lib/site"
import "./global.css"

// The app's faces: Geist for everything, Geist Mono for addresses, ids and code.
const sans = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" })
const mono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" })

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name} docs`, template: `%s · ${SITE.title} docs` },
  description: `Everything Mitome does, and how: private forms, fair spots and tickets, proven on Midnight. ${SITE.description}`,
  applicationName: SITE.title,
  icons: { icon: "/favicon.svg" },
  openGraph: {
    siteName: SITE.title,
    type: "website",
    images: [{ url: "/og/home.png", width: OG.width, height: OG.height }],
  },
  twitter: { card: "summary_large_image" },
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FFFFFF" },
    { media: "(prefers-color-scheme: dark)", color: "#0A0A0A" },
  ],
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable} font-sans`} suppressHydrationWarning>
      <body className="flex min-h-screen flex-col">
        <Provider>{children}</Provider>
      </body>
    </html>
  )
}
