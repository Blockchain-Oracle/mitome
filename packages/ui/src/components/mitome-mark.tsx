import { cn } from "#lib/utils"

/**
 * Mitome's mark: the impression of a mitome-in, the small round personal seal
 * used in Japan to approve a document without signing your full name. An ink
 * disc with the seal's border ring, drawn in currentColor so it follows the theme.
 */
export function MitomeMark({ className, ...props }: React.ComponentProps<"svg">) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className={cn("size-5 shrink-0", className)}
      {...props}
    >
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <circle cx="12" cy="12" r="8.25" stroke="var(--mark-cut, var(--background))" strokeWidth="1.5" />
      <path
        d="M8.25 12.25 10.75 14.75 15.75 9.25"
        stroke="var(--mark-cut, var(--background))"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** The mark with the word, for headers and the sign-in page. */
export function MitomeLogo({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span className={cn("inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight", className)} {...props}>
      <MitomeMark />
      Mitome
    </span>
  )
}
