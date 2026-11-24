import { createMDX } from "fumadocs-mdx/next"

const withMDX = createMDX()

/**
 * Mitome's landing page and docs: a static export (`out/`) served by one small nginx container,
 * so the site needs no Node server and almost no memory.
 */
/** @type {import('next').NextConfig} */
const config = {
  output: "export",
  reactStrictMode: true,
  images: { unoptimized: true },
}

export default withMDX(config)
