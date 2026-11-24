import type { Brand } from "@/components/logo-cloud"

/**
 * The outside services Mitome really works with (from the code: the form contract and answers on
 * Midnight; apps/verify's checks: ZKPassport, GitHub, Discord and X sign-in, Ethereum and Base
 * balances; apps/api: Resend email and PostgreSQL). Marks are Simple Icons (CC0) and Midnight's own
 * logo in public/logos; a service without one shows its name alone.
 */
export const BRANDS: Brand[] = [
  { name: "Midnight", logo: "midnight" },
  { name: "ZKPassport" },
  { name: "GitHub", logo: "github" },
  { name: "Discord", logo: "discord" },
  { name: "X", logo: "x" },
  { name: "Ethereum", logo: "ethereum" },
  { name: "Base" },
  { name: "Resend", logo: "resend" },
  { name: "PostgreSQL", logo: "postgresql" },
]
