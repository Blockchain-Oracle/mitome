# Third-party notices

Mitome is licensed under Apache-2.0. It builds on the work below; each keeps its own licence.

## Code adapted into this repository

| From | Licence | Where in Mitome |
|---|---|---|
| [midnight-examples](https://github.com/midnightntwrk/midnight-examples) `examples/voting` | Apache-2.0 | The multi-recipient sealed box (`packages/crypto/src/sealed-box.ts`), the low-order X25519 key list and the `kernel.self()`-scoped nullifier in `form.compact`, contract and witness wiring, the Vitest setup |
| midnight-examples `examples/private-party` | Apache-2.0 | The fee sponsorship pattern (`packages/contract/src/wallet.ts`, `walletless.ts`) |
| midnight-examples `packages/mnkit` UI template | Apache-2.0 | The browser private-state provider (`apps/web/src/features/respond/private-state.ts`) and the Vite setup for Midnight in the browser |
| [midnight-cnight-to-dust-dapp](https://github.com/midnightntwrk/midnight-cnight-to-dust-dapp) | Apache-2.0 | The paths of Midnight's logo (`apps/site/components/mark.tsx`, `apps/site/public/logos/midnight.svg`) |
| [shadcn/ui](https://ui.shadcn.com) | MIT | The base of the components in `packages/ui` |
| [Noto Serif JP](https://fonts.google.com/noto/specimen/Noto+Serif+JP) | SIL Open Font License 1.1 | The outline of the character 認 in Mitome's seal (`packages/ui/src/components/seal.tsx`, the favicons and `apps/web/public/mitome-mark.png`) |

## Main dependencies

| Project | Licence | Used for |
|---|---|---|
| Midnight: Compact, compact-runtime, midnight-js, wallet SDK, ledger, zkir | Apache-2.0 | The form contract, proving, deploying, the sponsor |
| [@noble/curves, ciphers, hashes](https://paulmillr.com/noble/) | MIT | All of Mitome's cryptography |
| [@zkpassport/sdk](https://zkpassport.id) | Apache-2.0 | Passport and ID checks |
| [viem](https://viem.sh) | MIT | Wallet signatures and token balances |
| React, TanStack Router, Query, Table and Virtual, Motion | MIT | The web app |
| Hono, Better Auth | MIT | The API and checker; sign-in |
| Drizzle ORM | Apache-2.0 | The database |
| [Fumadocs](https://fumadocs.dev), Next.js | MIT | This documentation site |
| [Geist and Geist Mono](https://vercel.com/font) | SIL Open Font License 1.1 | Type |
| [Lucide](https://lucide.dev) | ISC | Icons |
| [Simple Icons](https://simpleicons.org) | CC0-1.0 | Brand marks of GitHub, Discord, X, Ethereum, Resend and PostgreSQL |
| [Midnight's mark](https://github.com/midnightntwrk/midnight-docs/blob/main/static/img/midnight-logo.svg) | Midnight's brand | The ring mark in `packages/ui/src/components/midnight-mark.tsx`, shown wherever Mitome says something happens on Midnight |
| [country-flag-icons](https://gitlab.com/catamphetamine/country-flag-icons) | MIT | Country flags in the country check |
| [Source Serif 4](https://github.com/adobe-fonts/source-serif) | SIL Open Font License 1.1 | Editorial text |
| [barcode-detector](https://github.com/Sec-ant/barcode-detector) and [zxing-wasm](https://github.com/Sec-ant/zxing-wasm) (ZXing-C++, Apache-2.0) | MIT | Reading ticket QR codes at the door on browsers without a built-in reader |
| [node-qrcode](https://github.com/soldair/node-qrcode) | MIT | QR codes for form links and tickets |
| [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) (Apache-2.0) and [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) (MIT) | Apache-2.0, MIT | The MCP server AI agents connect to, and the form preview shown in their chats |
| Better Auth's MCP, OAuth provider and CIMD plugins | MIT | Signing AI agents in to a workspace |
| [vite-plugin-singlefile](https://github.com/richardtallent/vite-plugin-singlefile) | MIT | Building the in-chat preview as one file |
| [web-push](https://github.com/web-push-libs/web-push) 3.6.7, unmodified | MPL-2.0 | Sending reminders to browsers that turned them on (Web Push, VAPID) |

Brand names and logos belong to their owners and are used only to name the services Mitome works with.
