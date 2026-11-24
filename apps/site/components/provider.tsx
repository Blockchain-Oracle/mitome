"use client"

import { RootProvider } from "fumadocs-ui/provider/next"
import type { ReactNode } from "react"

/** Light and dark follow the device, like the app. Search lives in the docs. */
export function Provider({ children }: { children: ReactNode }) {
  return (
    <RootProvider search={{ enabled: false }} theme={{ defaultTheme: "system", enableSystem: true }}>
      {children}
    </RootProvider>
  )
}
