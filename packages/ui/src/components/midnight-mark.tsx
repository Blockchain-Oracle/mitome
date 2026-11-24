// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Midnight's mark (the ring and its three squares), from Midnight's own docs
// (github.com/midnightntwrk/midnight-docs, static/img/midnight-logo.svg). Shown
// wherever Mitome says something happens on Midnight; drawn in currentColor.
import * as React from "react"
import { cn } from "#lib/utils"

export function MidnightMark({ className, title = "Midnight", ...props }: React.SVGProps<SVGSVGElement> & { title?: string }) {
  return (
    <svg viewBox="-0.5 0.3 36.1 36" role="img" aria-label={title} className={cn("inline-block size-4 shrink-0", className)} {...props}>
      <path fill="currentColor" fillRule="evenodd" d="M17.5597 0.790039C7.88697 0.790039 0.0472412 8.62417 0.0472412 18.29C0.0472412 27.9559 7.88697 35.79 17.5597 35.79C27.2325 35.79 35.0722 27.9559 35.0722 18.29C35.0722 8.62417 27.2325 0.790039 17.5597 0.790039ZM17.5597 32.5623C9.68306 32.5623 3.27725 26.1586 3.27725 18.29C3.27725 10.4214 9.68306 4.01774 17.5597 4.01774C25.4364 4.01774 31.8422 10.4214 31.8422 18.29C31.8422 26.1586 25.434 32.5623 17.5597 32.5623Z M19.2033 16.6482H15.9166V19.9325H19.2033V16.6482Z M19.2033 11.4609H15.9166V14.7453H19.2033V11.4609Z M19.2033 6.27539H15.9166V9.55972H19.2033V6.27539Z" />
    </svg>
  )
}
