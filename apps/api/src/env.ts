// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Every setting the API reads, checked once at start. Local development needs
// none of them set: the defaults point at infra/compose.yml (Postgres) and
// packages/contract/compose.yml (the local Midnight network).
import { z } from 'zod';

const list = z
  .string()
  .transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean));

export const NETWORKS = ['local', 'preview', 'preprod'] as const;
export type Network = (typeof NETWORKS)[number];

const Env = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().default(8787),
  DATABASE_URL: z.string().default('postgres://mitome:mitome@127.0.0.1:5433/mitome'),
  /** Where the owner app and respondent pages are served (CORS, auth redirects). */
  APP_ORIGINS: list.default(['http://localhost:5174']),
  /** The public URL of this API (Better Auth's baseURL). */
  BETTER_AUTH_URL: z.url().default('http://localhost:8787'),
  /**
   * Earlier public addresses of this API that still answer, comma-separated (the server's own address,
   * from before Mitome had a domain). Email links return to the address they were asked from, and
   * agents connected at one keep working.
   */
  API_ALIASES: list.pipe(z.array(z.url())).default([]),
  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  /** Where the API fetches the in-chat form preview (mcp-preview.html) for agents; defaults to the app's origin. */
  MCP_PREVIEW_ORIGIN: z.url().optional(),
  /** WebAuthn relying party: the app's registrable domain (mitome.site), or localhost. */
  PASSKEY_RP_ID: z.string().default('localhost'),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('Mitome <hello@mitome.site>'),
  MIDNIGHT_NETWORK: z.enum(NETWORKS).default('local'),
  /**
   * Every network this server publishes forms to, comma-separated, for example
   * "preview,preprod". The first is the default for new forms. Unset: just
   * MIDNIGHT_NETWORK.
   */
  MIDNIGHT_NETWORKS: list.pipe(z.array(z.enum(NETWORKS)).min(1)).optional(),
  /** Mitome's checker verifying key as "x,y" (decimal); its secret half lives in apps/verify. */
  CHECKER_VERIFYING_KEY: z.string().regex(/^\d+,\d+$/).optional(),
  /** Answers sponsored per IP address per hour, across all forms. */
  SPONSOR_PER_IP_PER_HOUR: z.coerce.number().int().default(30),
  /** "Try it now" guests: new guest workspaces per address per hour, forms each guest can publish, and guest publishes per day in all. */
  GUEST_SIGNUPS_PER_IP_PER_HOUR: z.coerce.number().int().default(5),
  GUEST_FORMS_PER_WORKSPACE: z.coerce.number().int().default(3),
  GUEST_PUBLISHES_PER_DAY: z.coerce.number().int().default(40),
  /** Answers sponsored per form per minute (bot floods). */
  SPONSOR_PER_FORM_PER_MINUTE: z.coerce.number().int().default(60),
  /** Reverse proxies in front of the API (Coolify's Traefik: 1). 0 ignores X-Forwarded-For. */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
});

const parsed = Env.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid API settings:', z.prettifyError(parsed.error));
  process.exit(1);
}
export const env = parsed.data;
export const isProduction = env.NODE_ENV === 'production';
/** The networks this server publishes to; the first is the default. */
export const networks: Network[] = [...new Set(env.MIDNIGHT_NETWORKS ?? [env.MIDNIGHT_NETWORK])];

if (isProduction && !env.BETTER_AUTH_SECRET) {
  console.error('BETTER_AUTH_SECRET must be set in production');
  process.exit(1);
}
