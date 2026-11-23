import { cn } from "#lib/utils"
import { Seal } from "#components/seal"

/**
 * Mitome's mark: the seal itself. Mitome is named after the mitome-in, the
 * small personal seal used in Japan to approve a document without signing your
 * full name; the mark is its impression, a vermilion disc with 認 ("approved")
 * cut out. `tone="ink"` draws it in the text colour for places where vermilion
 * would claim a meaning it doesn't have (a quiet footer, for example).
 */
export function MitomeMark({
  className,
  tone = "seal",
  ...props
}: React.ComponentProps<"svg"> & { tone?: "seal" | "ink" }) {
  return (
    <Seal
      variant="solid"
      className={cn("size-5", tone === "ink" ? "text-current" : "text-seal", className)}
      {...props}
    />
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
