/**
 * Mitome's landing page: a static export (`out/`) served by one small nginx container, so the site needs no
 * Node server and almost no memory. The docs are their own app (apps/docs) on their own address.
 */
/** @type {import('next').NextConfig} */
const config = {
  output: "export",
  reactStrictMode: true,
  images: { unoptimized: true },
}

export default config
