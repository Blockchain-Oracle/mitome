import { cn } from "#lib/utils"

/**
 * The seal: the impression of a mitome-in, the small personal seal used in
 * Japan to approve a document, carrying the character 認 ("approved").
 * Vermilion is reserved for it: it marks an entry that was recorded, a check
 * that passed and a winner, and nothing else.
 *
 * The glyph is Noto Serif JP Black (SIL Open Font License 1.1), converted to a
 * path so the seal looks the same on every device without loading a font.
 */
const GLYPH =
  "M435 778H872V750H444ZM807 778H797L863 841L977 747Q967 734 938 728Q935 614 929 546Q923 478 910 442Q897 406 873 388Q851 371 821.5 362Q792 353 751 353Q751 382 748.5 404.5Q746 427 736 440Q726 454 710.5 463.5Q695 473 669 480L670 491Q682 490 698 489.5Q714 489 729.5 488.5Q745 488 753 488Q771 488 779 496Q793 508 798.5 573.5Q804 639 807 778ZM444 671Q535 684 596.5 674.5Q658 665 694 643Q730 621 744 593.5Q758 566 752.5 541.5Q747 517 725 503Q703 489 669 495Q643 525 603 556.5Q563 588 519.5 616Q476 644 438 662ZM556 377Q630 387 677.5 377Q725 367 750 346Q775 325 780.5 300Q786 275 775.5 254Q765 233 743 224.5Q721 216 690 227Q677 254 654 281Q631 308 603.5 331.5Q576 355 549 369ZM822 258Q889 229 925 194Q961 159 973 125Q985 91 978 63Q971 35 952 19.5Q933 4 907 6Q881 8 855 34Q856 72 850 110.5Q844 149 834 185.5Q824 222 812 254ZM560 778H707V762Q696 666 667 587Q638 508 576 446.5Q514 385 404 342L396 354Q458 409 492 472.5Q526 536 541 611.5Q556 687 560 778ZM535 292 687 280Q684 258 657 254V66Q657 58 660 54.5Q663 51 675 51H711Q721 51 729.5 51Q738 51 743 51Q749 52 754 53.5Q759 55 763 61Q770 70 780.5 95Q791 120 802 153H813L816 58Q838 48 844.5 36Q851 24 851 7Q851 -16 835.5 -33.5Q820 -51 786 -60Q752 -69 696 -69H636Q592 -69 570.5 -60Q549 -51 542 -29Q535 -7 535 32ZM470 258H483Q507 203 513 157Q519 111 511 77Q503 43 485 23Q472 9 451 5.5Q430 2 410.5 11Q391 20 381 40Q369 68 380.5 92Q392 116 416 131Q429 142 442.5 162.5Q456 183 464.5 208.5Q473 234 470 258ZM71 778H237L294 854Q294 854 311.5 839.5Q329 825 353.5 804.5Q378 784 397 766Q393 750 370 750H79ZM66 520H241L297 594Q297 594 314 580Q331 566 354.5 546Q378 526 397 508Q393 492 370 492H74ZM66 389H241L297 463Q297 463 314 449Q331 435 354.5 415Q378 395 397 377Q393 361 370 361H74ZM18 651H287L343 726Q343 726 360.5 712Q378 698 402.5 677.5Q427 657 446 639Q442 623 419 623H26ZM65 250V301L194 250H327V222H190V-56Q190 -61 174.5 -70.5Q159 -80 134.5 -87.5Q110 -95 83 -95H65ZM261 250H252L308 310L423 223Q419 218 410 212.5Q401 207 387 205V-22Q387 -26 370 -34.5Q353 -43 329 -50Q305 -57 283 -57H261ZM129 34H327V6H129Z"

/** Glyph bounds in font units (x 18..980.6, y -95..854); the centre is moved to the seal's centre. */
const GLYPH_TRANSFORM = "translate(50 50) scale(0.0585 -0.0585) translate(-499.3 -379.5)"

type SealProps = React.ComponentProps<"svg"> & {
  /**
   * `impression`: a ring and the character in vermilion, as stamped on paper (for large moments).
   * `solid`: a vermilion disc with the character cut out (legible at icon size).
   */
  variant?: "impression" | "solid"
  /** Spoken name; omit when the seal sits beside text that already says it. */
  title?: string
}

export function Seal({ variant = "impression", title, className, ...props }: SealProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      className={cn("size-6 shrink-0 text-seal", className)}
      {...props}
    >
      {title ? <title>{title}</title> : null}
      {variant === "impression" ? (
        <>
          <circle cx="50" cy="50" r="45.5" fill="none" stroke="currentColor" strokeWidth="5.6" />
          <path fill="currentColor" transform={GLYPH_TRANSFORM} d={GLYPH} />
        </>
      ) : (
        <>
          <circle cx="50" cy="50" r="48" fill="currentColor" />
          <circle cx="50" cy="50" r="42" fill="none" stroke="var(--seal-cut, var(--background))" strokeWidth="1.8" />
          <path fill="var(--seal-cut, var(--background))" transform={GLYPH_TRANSFORM} d={GLYPH} />
        </>
      )}
    </svg>
  )
}
