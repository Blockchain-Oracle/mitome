// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// What each template starts with: real questions and checks, ready to edit.
// Countries and lists are left for the owner to pick (a check without them
// isn't valid yet, so those blocks start with sensible defaults instead).
import { FORM_DOCUMENT_VERSION, FormDocumentSchema, type Block, type FormDocument } from '@mitome/form-schema';

let counter = 0;
const id = (prefix: string) => `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}`;

export const q = {
  short: (title: string, required = false): Block => ({ id: id('q'), type: 'short_text', title, required }),
  long: (title: string, required = false): Block => ({ id: id('q'), type: 'long_text', title, required }),
  email: (title: string, required = true): Block => ({ id: id('q'), type: 'email', title, required }),
  url: (title: string): Block => ({ id: id('q'), type: 'url', title, required: false }),
  choice: (title: string, labels: string[], multiple = false): Block => ({
    id: id('q'),
    type: multiple ? 'multiple_choice' : 'single_choice',
    title,
    required: true,
    choices: labels.map((label) => ({ id: id('c'), label })),
    allowOther: false,
    shuffle: false,
  }) as Block,
  yesNo: (title: string): Block => ({ id: id('q'), type: 'yes_no', title, required: true }),
  nps: (title: string): Block => ({ id: id('q'), type: 'opinion_scale', title, required: true, from: 0, to: 10, labels: { start: 'Not likely', end: 'Very likely' } }),
  rating: (title: string): Block => ({ id: id('q'), type: 'rating', title, required: true, steps: 5, shape: 'star' }),
  consent: (title: string, statement: string): Block => ({ id: id('q'), type: 'consent', title, statement, required: true }),
};

export const check = {
  person: (): Block => ({ id: id('v'), type: 'verification', title: 'Confirm you’re one real person', description: 'Tap your passport on your phone. Nothing on it is shared, and you can enter only once.', check: { kind: 'person' } }),
  age: (minAge = 18): Block => ({ id: id('v'), type: 'verification', title: `Confirm you are ${minAge} or older`, description: 'Only "yes" is shared, never your date of birth.', check: { kind: 'age', minAge } }),
  country: (): Block => ({ id: id('v'), type: 'verification', title: 'Confirm where you are from', description: 'Only whether your country is allowed is shared.', check: { kind: 'country', mode: 'block', countries: ['PRK', 'IRN', 'SYR', 'CUB'] } }),
  identity: (): Block => ({ id: id('v'), type: 'verification', title: 'Confirm your identity', description: 'A valid document, checked against sanctions lists. Your name and number stay with you.', check: { kind: 'identity', sanctions: true, faceMatch: false } }),
  workEmail: (domain = 'yourcompany.com'): Block => ({ id: id('v'), type: 'verification', title: 'Confirm your work email', description: "We'll send you a code. The form's team never sees your address.", check: { kind: 'email', mode: 'domain', domains: [domain] } }),
  token: (): Block => ({
    id: id('v'),
    type: 'verification',
    title: 'Hold at least 1 USDC',
    description: 'Sign a free message with your wallet. Nothing moves.',
    check: { kind: 'token', chain: 'base', standard: 'erc20', contract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', minBalance: '1000000', label: 'USDC' },
  }),
};

const DAY = 24 * 60 * 60;
/** A closing time `days` from now, on the hour, so a template's draw date reads cleanly. */
export const closesIn = (days: number) => Math.ceil((Date.now() / 1000 + days * DAY) / 3600) * 3600;

/** An evening `days` from now: 19:00 local, `hours` long (Unix seconds). */
export function eveningIn(days: number, hours = 4) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(19, 0, 0, 0);
  const startsAt = Math.floor(d.getTime() / 1000);
  return { startsAt, endsAt: startsAt + hours * 3600, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone };
}

function form(
  title: string,
  welcome: string,
  blocks: Block[],
  ending = 'Thanks, your answer is in.',
  settings: Record<string, unknown> = {},
  buttonLabel = 'Start',
  cover?: string,
): FormDocument {
  return FormDocumentSchema.parse({
    version: FORM_DOCUMENT_VERSION,
    title,
    welcome: { enabled: true, title, description: welcome, buttonLabel },
    blocks,
    endings: [{ id: id('end'), type: 'thank_you', title: ending }],
    settings,
    theme: cover ? { coverImageUrl: cover } : {},
  });
}

/** An event form: a date, a place to fill in, a ticket for each spot and a cover. */
/** The place is left for the owner: publishing asks for it (a venue, or "Online"). */
const event = (days: number, hours: number, extra: Record<string, unknown> = {}) => ({
  event: eveningIn(days, hours),
  tickets: true,
  ...extra,
});

export const TEMPLATE_DOCUMENTS: Record<string, () => FormDocument> = {
  blank: () =>
    FormDocumentSchema.parse({
      version: FORM_DOCUMENT_VERSION,
      title: 'Untitled form',
      blocks: [],
      endings: [{ id: id('end'), type: 'thank_you', title: 'Thanks, your answer is in.' }],
      settings: {},
      theme: {},
    }),
  // The rule (context/product-fidelity/templates-review.md): ask only what the organiser uses, and prove
  // only what the form breaks without: one real person when something is scarce or counted, age only
  // for an age-restricted event, country or identity only where the law or the money demands it.

  // Events
  rsvp: () =>
    form(
      'You’re invited',
      'An over-18 night. You prove your age on your phone; only “yes” is shared, never your birthday.',
      [
        q.short('Your name', true),
        q.short('Your guest’s name (if you’re bringing one)'),
        q.short('Anything we should know about food?'),
        q.consent('House rules', 'I agree to the event’s code of conduct.'),
        check.age(18),
      ],
      'You’re on the list. Your ticket is on your receipt; show it at the door.',
      { ...event(14, 4), guests: 1 },
      'RSVP',
      '/covers/asanoha-shu.svg',
    ),
  meetup: () =>
    form(
      'Community meetup',
      '60 seats, first come. Bring your ticket; we scan it at the door.',
      [q.short('What should we call you?', true), q.email('Where should we send the venue details?'), q.long('What are you working on?'), q.yesNo('First time at one of our meetups?')],
      'Your seat is saved. Your ticket is on your receipt.',
      { responseLimit: 60, fullMessage: 'All 60 seats are taken. Thanks for stopping by.', ...event(7, 3) },
      'Get a seat',
      '/covers/ichimatsu-night.svg',
    ),
  'launch-party': () =>
    form(
      'Launch party',
      '200 spots, drawn fairly after entries close. Over 18s, one entry each, and every ticket admits you and a friend.',
      [q.short('What should we call you?', true), check.age(18), check.person()],
      'You’re in the draw. If you win, your ticket appears on your receipt.',
      { closesAt: closesIn(5), draw: { winners: 200 }, ...event(12, 5), guests: 1 },
      'Enter the draw',
      '/covers/seigaiha-night.svg',
    ),
  'ticket-lottery': () =>
    form(
      'Win a ticket',
      '20 tickets, drawn after entries close. One entry per real person, and nobody can rig the draw.',
      [q.short('What should we call you?', true), q.choice('How did you hear about it?', ['A friend', 'Social media', 'Newsletter', 'Somewhere else']), check.person()],
      'You’re in the draw. Keep your receipt: if you win, your ticket appears there.',
      { closesAt: closesIn(7), draw: { winners: 20 }, ...event(14, 4) },
      'Enter the draw',
      '/covers/uroko-shu.svg',
    ),
  workshop: () =>
    form(
      'Workshop seats',
      '30 seats, first come, each with a ticket for the door.',
      [q.short('Your name', true), q.choice('How much have you built before?', ['Just starting', 'A few projects', 'I ship for a living']), q.email('Where should we send the materials?')],
      'Your seat is booked. Your ticket is on your receipt.',
      { responseLimit: 30, fullMessage: 'The workshop is full. Thanks for stopping by.', ...event(10, 3) },
      'Book a seat',
      '/covers/kikko-ink.svg',
    ),

  // Fair entry
  'limited-drop': () =>
    form(
      'Limited drop',
      '100 pieces for fans, not resellers: one entry per real person, drawn after entries close.',
      [q.short('Your name', true), q.choice('Which size?', ['S', 'M', 'L', 'XL']), check.person()],
      'You’re in the draw. Keep your receipt to see if you won.',
      { closesAt: closesIn(3), draw: { winners: 100 } },
      'Enter the draw',
    ),
  giveaway: () =>
    form(
      'Giveaway',
      '3 winners, drawn by Midnight after entries close. Real people from allowed countries, one entry each.',
      [q.short('What should we call you?', true), q.choice('How did you find us?', ['X', 'Discord', 'A friend', 'Somewhere else']), check.person(), check.country()],
      'You’re in. Keep your receipt to see if you won.',
      { closesAt: closesIn(5), draw: { winners: 3 } },
      'Enter',
    ),
  'beta-spots': () =>
    form(
      'Beta testers',
      '40 spots, first come. One per real person, so every spot goes to someone who’ll use it.',
      [
        q.short('What should we call you?', true),
        q.choice('Which phone will you test on?', ['iPhone', 'Android']),
        q.email('Where should we send your invite?'),
        q.long('What would you use it for?'),
        check.person(),
      ],
      'Your spot is saved. Watch your inbox.',
      { responseLimit: 40, fullMessage: 'All 40 beta spots are taken. Thanks for your interest.' },
      'Grab a spot',
    ),
  airdrop: () =>
    form(
      'Airdrop eligibility',
      'One claim per real person, checked against sanctions lists. Your passport never leaves your phone.',
      [q.short('Wallet address to receive it', true), check.person(), check.identity()],
      'You’re eligible. Watch your wallet.',
    ),
  vote: () =>
    form(
      'Community vote',
      'One real person, one vote. Nobody, not even us, can see who voted for what.',
      [q.choice('What should we build next?', ['Mobile app', 'More languages', 'Lower fees']), q.long('Why? (optional)'), check.person()],
      'Your vote is counted. Your receipt proves it, without saying who you are.',
      { closesAt: closesIn(5) },
      'Vote',
    ),

  // Sign-ups
  waitlist: () =>
    form('Join the waitlist', 'One spot per real person. No bots, no duplicates.', [q.email('Where should we send your invite?'), q.short('What will you use it for?'), check.person()], 'You’re on the list.'),
  application: () =>
    form('Grant application', 'Tell us about your project. One application per person, from an allowed country.', [
      q.short('Your name', true),
      q.short('Project name', true),
      q.email('How can we reach you?'),
      q.url('Link to the project'),
      q.long('What will you build with the grant?', true),
      q.choice('How much are you asking for?', ['Under $5k', '$5k to $25k', 'Over $25k']),
      check.person(),
      check.country(),
    ]),

  // Feedback
  'team-feedback': () =>
    form('Anonymous team feedback', 'Only the team can answer. We read your answer, never your email address.', [
      q.rating('How was this month?'),
      q.long('What should we start doing?'),
      q.long('What should we stop doing?'),
      check.workEmail(),
    ]),
  survey: () =>
    form(
      'Token holder survey',
      'One answer per holder. Change the token in the check to yours.',
      [q.nps('How likely are you to recommend us?'), q.choice('What do you want next?', ['Lower fees', 'More chains', 'Better docs'], true), q.long('Anything else?'), check.token()],
    ),
};
