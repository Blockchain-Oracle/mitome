// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// What each template starts with: real questions and checks, ready to edit.
// Countries and lists are left for the owner to pick (a check without them
// isn't valid yet, so those blocks start with sensible defaults instead).
import { FORM_DOCUMENT_VERSION, FormDocumentSchema, type Block, type FormDocument } from '@mitome/form-schema';

let counter = 0;
const id = (prefix: string) => `${prefix}_${Date.now().toString(36)}${(counter++).toString(36)}`;

const q = {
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

const check = {
  person: (): Block => ({ id: id('v'), type: 'verification', title: 'Confirm you are a real person', description: 'Scan your passport or ID with the ZKPassport app. Nothing on it is shared.', check: { kind: 'person' } }),
  age: (minAge = 18): Block => ({ id: id('v'), type: 'verification', title: `Confirm you are ${minAge} or older`, description: 'Only "yes" is shared, never your date of birth.', check: { kind: 'age', minAge } }),
  country: (): Block => ({ id: id('v'), type: 'verification', title: 'Confirm where you are from', description: 'Only whether your country is allowed is shared.', check: { kind: 'country', mode: 'block', countries: ['PRK', 'IRN', 'SYR', 'CUB'] } }),
  identity: (): Block => ({ id: id('v'), type: 'verification', title: 'Confirm your identity', description: 'A valid document, checked against sanctions lists. Your name and number stay with you.', check: { kind: 'identity', sanctions: true, faceMatch: false } }),
  workEmail: (domain = 'yourcompany.com'): Block => ({ id: id('v'), type: 'verification', title: 'Confirm your work email', description: "We'll send you a code. The form's team never sees your address.", check: { kind: 'email', mode: 'domain', domains: [domain] } }),
  account: (): Block => ({ id: id('v'), type: 'verification', title: 'Connect your GitHub or Discord', description: 'Only that you have an account is shared.', check: { kind: 'account', providers: ['github', 'discord'] } }),
  token: (): Block => ({
    id: id('v'),
    type: 'verification',
    title: 'Hold at least 1 USDC',
    description: 'Sign a free message with your wallet. Nothing moves.',
    check: { kind: 'token', chain: 'base', standard: 'erc20', contract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', minBalance: '1000000', label: 'USDC' },
  }),
};

function form(title: string, welcome: string, blocks: Block[], ending = 'Thanks, your answer is in.'): FormDocument {
  return FormDocumentSchema.parse({
    version: FORM_DOCUMENT_VERSION,
    title,
    welcome: { enabled: true, title, description: welcome, buttonLabel: 'Start' },
    blocks,
    endings: [{ id: id('end'), type: 'thank_you', title: ending }],
    settings: {},
    theme: {},
  });
}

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
  waitlist: () =>
    form('Join the waitlist', 'One spot per person. No bots, no duplicates.', [q.email('Where should we send your invite?'), q.short('What will you use it for?'), check.person()], "You're on the list."),
  allowlist: () =>
    form(
      'Allowlist sign-up',
      'Prove you qualify without sharing your documents.',
      [q.short('Your wallet address', true), q.url('Link to your X profile'), check.person(), check.country(), check.identity()],
      "You're on the allowlist.",
    ),
  beta: () =>
    form('Beta testers', 'Help us shape what we build next.', [
      q.short('What should we call you?', true),
      q.choice('How do you build?', ['Solo', 'In a small team', 'At a large company']),
      q.long('What would you test first?'),
      check.account(),
    ]),
  application: () =>
    form('Grant application', 'Tell us about your project. One application per person.', [
      q.short('Project name', true),
      q.url('Link to the project'),
      q.long('What will you build with the grant?', true),
      q.choice('How much are you asking for?', ['Under $5k', '$5k to $25k', 'Over $25k']),
      check.person(),
      check.country(),
    ]),
  rsvp: () =>
    form('Event RSVP', 'Over-18 event. Your date of birth stays private.', [
      q.short('Your name', true),
      q.choice('Will you bring a guest?', ['Just me', 'Me and one guest']),
      q.consent('House rules', 'I agree to the event code of conduct.'),
      check.age(18),
    ]),
  'team-feedback': () =>
    form('Anonymous team feedback', 'Only the team can answer. The team reads your answer, never your email address.', [
      q.rating('How was this month?'),
      q.long('What should we start doing?'),
      q.long('What should we stop doing?'),
      check.workEmail(),
    ]),
  survey: () =>
    form('Community survey', 'One answer per holder.', [q.nps('How likely are you to recommend us?'), q.choice('What do you want next?', ['Lower fees', 'More chains', 'Better docs'], true), q.long('Anything else?'), check.token()]),
  airdrop: () =>
    form(
      'Airdrop eligibility',
      'Real, unique people only. Your documents never leave your phone.',
      [q.short('Your wallet address', true), check.person(), check.country(), check.identity()],
      "You're eligible. Watch your wallet.",
    ),
};
