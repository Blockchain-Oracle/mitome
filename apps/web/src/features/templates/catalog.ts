import {
  CalendarCheckIcon,
  FilePenLineIcon,
  FilePlus2Icon,
  FlaskConicalIcon,
  GiftIcon,
  HourglassIcon,
  ListChecksIcon,
  MessageSquareLockIcon,
  ChartBarIcon,
  type LucideIcon,
} from 'lucide-react';
import { checksOf, type CheckKind, type FormDocument } from '@mitome/form-schema';
import { TEMPLATE_DOCUMENTS } from './documents';

/** The checks a form can ask for (verification blocks), in plain words. */
export const CHECK_LABELS: Record<CheckKind, string> = {
  age: 'Minimum age',
  country: 'Country',
  person: 'Real person',
  identity: 'Identity check',
  email: 'Email',
  account: 'GitHub, Discord or X',
  token: 'Holds a token',
  wallet: 'On your wallet list',
};

export type Template = {
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  document: () => FormDocument;
  /** Read from the template's own document, so the card can't drift from it. */
  checks: CheckKind[];
};

const template = (id: string, name: string, description: string, icon: LucideIcon): Template => {
  const document = TEMPLATE_DOCUMENTS[id]!;
  return { id, name, description, icon, document, checks: checksOf(document()).map((c) => c.kind) };
};

export const TEMPLATES: readonly Template[] = [
  template('blank', 'Blank form', 'Start from nothing and add the questions and checks you need.', FilePlus2Icon),
  template('waitlist', 'Waitlist', 'Sign-ups from real people, one each, so bots can’t jump the queue.', HourglassIcon),
  template('allowlist', 'Allowlist sign-up', 'Take wallet addresses only from people who pass your checks.', ListChecksIcon),
  template('beta', 'Beta testers', 'Recruit testers from your GitHub or Discord community.', FlaskConicalIcon),
  template('application', 'Application', 'Grants, ambassadors and fellowships, with one application per person.', FilePenLineIcon),
  template('rsvp', 'Event RSVP', 'Guest lists for over-18 events, with nobody’s birthday shared.', CalendarCheckIcon),
  template('team-feedback', 'Anonymous team feedback', 'Only your team can answer, and you never learn who said what.', MessageSquareLockIcon),
  template('survey', 'Community survey', 'One answer per holder of your token.', ChartBarIcon),
  template('airdrop', 'Airdrop eligibility', 'Real, unique people from allowed countries who aren’t on sanctions lists.', GiftIcon),
];
