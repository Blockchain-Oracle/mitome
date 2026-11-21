import type { ComponentProps } from "react"

/**
 * Mitome's mark (the same drawing as the app's): the impression of a mitome-in, the small round
 * personal seal used in Japan to approve a document without signing your full name. Drawn in
 * currentColor; the cut follows the page background.
 */
export function Mark({ size = 20, className = "", ...props }: { size?: number } & ComponentProps<"svg">) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" aria-hidden="true" className={`shrink-0 ${className}`} {...props}>
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <circle cx="12" cy="12" r="8.25" stroke="var(--color-fd-background)" strokeWidth="1.5" />
      <path d="M8.25 12.25 10.75 14.75 15.75 9.25" stroke="var(--color-fd-background)" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Midnight's mark (the ring and three squares), the paths from Midnight's own logo file
 * (midnightntwrk/midnight-cnight-to-dust-dapp, Apache-2.0), filled with currentColor.
 */
export function MidnightMark({ size = 16, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 36 36" width={size} height={size} fill="currentColor" aria-label="Midnight" role="img" className={`shrink-0 ${className}`}>
      <path d="M17.9799 0C8.05013 0 0 8.05935 0 18.0005C0 27.9417 8.05013 36.001 17.9799 36.001C27.9097 36.001 35.9598 27.9417 35.9598 18.0005C35.9598 8.05935 27.9097 0 17.9799 0ZM17.9799 32.6814C9.89414 32.6814 3.31587 26.0956 3.31587 18.0005C3.31587 9.90548 9.8931 3.31862 17.9799 3.31862C26.0667 3.31862 32.644 9.90443 32.644 17.9995C32.644 26.0945 26.0657 32.6803 17.9799 32.6803V32.6814Z" />
      <path d="M19.6676 16.3105H16.292V19.69H19.6676V16.3105Z" />
      <path d="M19.6676 10.9756H16.292V14.3551H19.6676V10.9756Z" />
      <path d="M19.6676 5.6416H16.292V9.0211H19.6676V5.6416Z" />
    </svg>
  )
}
