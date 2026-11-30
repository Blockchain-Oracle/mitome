// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
import { z } from 'zod';
import { DEFAULT_DATABASE_URL } from '@mitome/db';

const list = z.string().transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean));

const Env = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().default(8788),
  DATABASE_URL: z.string().default(DEFAULT_DATABASE_URL),
  /** Where respondent pages are served (CORS, OAuth popups report back here). */
  APP_ORIGINS: list.default(['http://localhost:5174']),
  /** This service's public URL (OAuth callbacks). X only accepts 127.0.0.1 (not localhost) in development. */
  PUBLIC_URL: z.url().default('http://127.0.0.1:8788'),
  /** Reverse proxies in front of the checker (Coolify's Traefik: 1). 0 ignores X-Forwarded-For. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  /** The service name ZKPassport binds proofs to; the browser uses the same one. */
  ZKPASSPORT_DOMAIN: z.string().default('app.mitome.site'),
  /** Accept ZKPassport's mock documents (local testing only; never in production). */
  ZKPASSPORT_DEV_MODE: z.stringbool().default(false),
  /** Ethereum RPC for ZKPassport's certificate registry (the SDK has a shared default). */
  ZKPASSPORT_RPC_URL: z.url().optional(),
  /** Public RPCs for token checks, tried in order. */
  ETHEREUM_RPC_URLS: list.default(['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org']),
  BASE_RPC_URLS: list.default(['https://base-rpc.publicnode.com', 'https://mainnet.base.org', 'https://base.drpc.org']),
  /** Mitome's checker key (a Jubjub scalar, decimal). Its public half is in every form contract. */
  MITOME_CHECKER_SIGNING_KEY: z.string().regex(/^\d+$/, 'MITOME_CHECKER_SIGNING_KEY must be set (run npm run setup:dev -w @mitome/api)'),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('Mitome <verify@mitome.site>'),
  GITHUB_CLIENT_ID: z.string().optional(),
  GITHUB_CLIENT_SECRET: z.string().optional(),
  DISCORD_CLIENT_ID: z.string().optional(),
  DISCORD_CLIENT_SECRET: z.string().optional(),
  X_CLIENT_ID: z.string().optional(),
  X_CLIENT_SECRET: z.string().optional(),
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid checker settings:', z.prettifyError(parsed.error));
  process.exit(1);
}
export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';

if (isProduction && env.ZKPASSPORT_DEV_MODE) {
  console.error('ZKPASSPORT_DEV_MODE accepts mock passports; it must be off in production');
  process.exit(1);
}
