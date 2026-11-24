// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Link previews. Chat apps and social sites (WhatsApp, iMessage, Slack, X, Discord, LinkedIn…) read a shared
// form link without running JavaScript, so the app's web server sends them here, by user agent, for the form's
// title, its welcome text, the event's date and place, and its cover. Only what the form already shows anyone
// who opens it: never counts, never anything from answers. A draft, archived or deleted form gets a plain Mitome card
// (a closed one keeps its card: its page says it's closed).
import { Hono } from 'hono';
import type { FormDocument } from '@mitome/form-schema';
import { env } from '../env.js';
import { publishedForm } from '../services/answers.js';

const APP = env.APP_ORIGINS[0]!;
const DEFAULT = {
  title: 'Mitome',
  description: 'A private form: answers are sealed in your browser and recorded on Midnight. Nobody needs an account or a wallet.',
  image: `${APP}/og/mitome.png`,
};

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

/** "Sat 12 Dec, 19:00 WAT", in the event's own zone (as the form page shows it). */
function when(event: NonNullable<FormDocument['settings']['event']>) {
  // An older event without a zone: UTC, labelled, rather than the server's own clock unlabelled.
  const zone = event.timeZone ?? 'UTC';
  try {
    return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: zone, timeZoneName: 'short' })
      .format(new Date(event.startsAt * 1000))
      .replace(/ at /, ', ');
  } catch {
    return new Date(event.startsAt * 1000).toUTCString();
  }
}

/** A built-in cover's PNG (the SVGs don't show in previews), or the owner's own image. */
function image(cover: string | undefined) {
  const builtIn = cover?.match(/^\/covers\/([a-z0-9-]+)\.svg$/);
  if (builtIn) return `${APP}/og/${builtIn[1]}.png`;
  return cover?.startsWith('https://') ? cover : DEFAULT.image;
}

export const ogRoutes = new Hono().get('/og/f/:slug', async (c) => {
  const slug = c.req.param('slug');
  let card = { ...DEFAULT, url: `${APP}/f/${encodeURIComponent(slug)}` };
  try {
    const { row, document: doc } = await publishedForm(slug);
    const event = doc.settings.event;
    const lead = event ? [when(event), event.place].filter(Boolean).join(' · ') : '';
    const welcome = doc.welcome?.enabled ? (doc.welcome.description ?? '') : '';
    card = {
      title: clip(doc.title, 90),
      description: clip([lead, welcome || DEFAULT.description].filter(Boolean).join('. '), 200),
      image: image(doc.theme.coverImageUrl),
      url: `${APP}/f/${row.slug}`,
    };
  } catch {
    // Not published, archived or deleted: the plain card.
  }
  const ours = card.image.startsWith(APP);
  c.header('cache-control', 'public, max-age=300');
  return c.html(`<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<title>${esc(card.title)}</title>
<meta name="description" content="${esc(card.description)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Mitome">
<meta property="og:title" content="${esc(card.title)}">
<meta property="og:description" content="${esc(card.description)}">
<meta property="og:url" content="${esc(card.url)}">
<meta property="og:image" content="${esc(card.image)}">${ours ? '\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">' : ''}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(card.title)}">
<meta name="twitter:description" content="${esc(card.description)}">
<meta name="twitter:image" content="${esc(card.image)}">
<link rel="canonical" href="${esc(card.url)}">
<meta http-equiv="refresh" content="0; url=${esc(card.url)}">
</head><body><a href="${esc(card.url)}">${esc(card.title)}</a></body></html>`);
});
