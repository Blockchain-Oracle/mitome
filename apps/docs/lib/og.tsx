import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { ImageResponse } from "next/og"
import { OG, SITE } from "./site"

/*
 * Link previews in the app's look: ink on white, a faint dot grid, Mitome's seal, Geist, and
 * Midnight's mark at the foot. Drawn once at build; fonts read from disk (assets/fonts, from
 * @fontsource/geist) so the build needs no network for them.
 */

const INK = "#171717"
const MUTED = "#666666"
const LINE = "#EBEBEB"

const font = (file: string) => readFile(join(process.cwd(), "assets/fonts", file))
const fontsOnce = Promise.all([font("geist-latin-400-normal.woff"), font("geist-latin-600-normal.woff"), font("geist-mono-latin-400-normal.woff")])

async function fonts() {
  const [regular, semibold, mono] = await fontsOnce
  return [
    { name: "Geist", data: regular, weight: 400 as const, style: "normal" as const },
    { name: "Geist", data: semibold, weight: 600 as const, style: "normal" as const },
    { name: "Geist Mono", data: mono, weight: 400 as const, style: "normal" as const },
  ]
}

function Seal({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="11" fill={INK} />
      <circle cx="12" cy="12" r="8.25" stroke="#fff" strokeWidth="1.5" />
      <path d="M8.25 12.25 10.75 14.75 15.75 9.25" stroke="#fff" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

function Midnight({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill={INK}>
      <path d="M17.9799 0C8.05013 0 0 8.05935 0 18.0005C0 27.9417 8.05013 36.001 17.9799 36.001C27.9097 36.001 35.9598 27.9417 35.9598 18.0005C35.9598 8.05935 27.9097 0 17.9799 0ZM17.9799 32.6814C9.89414 32.6814 3.31587 26.0956 3.31587 18.0005C3.31587 9.90548 9.8931 3.31862 17.9799 3.31862C26.0667 3.31862 32.644 9.90443 32.644 17.9995C32.644 26.0945 26.0657 32.6803 17.9799 32.6803V32.6814Z" />
      <path d="M19.6676 16.3105H16.292V19.69H19.6676V16.3105Z" />
      <path d="M19.6676 10.9756H16.292V14.3551H19.6676V10.9756Z" />
      <path d="M19.6676 5.6416H16.292V9.0211H19.6676V5.6416Z" />
    </svg>
  )
}

/** A preview card: a kicker (the section), the title, a line of description. */
export async function ogImage({ kicker, title, description }: { kicker: string; title: string; description?: string }) {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "64px 72px",
        background: "#FFFFFF",
        backgroundImage: "radial-gradient(circle at 1px 1px, #E4E4E4 1.5px, transparent 0)",
        backgroundSize: "28px 28px",
        color: INK,
        fontFamily: "Geist",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
        <Seal size={44} />
        <span style={{ fontSize: 34, fontWeight: 600, letterSpacing: -1 }}>{SITE.name}</span>
        <span style={{ width: 2, height: 30, background: LINE, margin: "0 6px" }} />
        <span style={{ fontSize: 24, color: MUTED }}>{kicker}</span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 22, maxWidth: 980, background: "#FFFFFF", padding: "8px 0" }}>
        <span style={{ fontSize: title.length > 40 ? 64 : 80, lineHeight: 1.02, letterSpacing: -3, fontWeight: 600 }}>{title}</span>
        {description ? <span style={{ fontSize: 28, lineHeight: 1.35, color: MUTED }}>{description}</span> : null}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 22, color: MUTED }}>
        <span>Built on</span>
        <Midnight size={24} />
        <span style={{ color: INK, fontWeight: 600 }}>Midnight</span>
        <span style={{ marginLeft: "auto", fontFamily: "Geist Mono" }}>{new URL(SITE.url).host}</span>
      </div>
    </div>,
    { ...OG, fonts: await fonts() },
  )
}
