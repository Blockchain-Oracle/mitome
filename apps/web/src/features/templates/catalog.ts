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
  PresentationIcon,
  ShoppingBagIcon,
  TicketIcon,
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
  /** How spots are handed out, if they're limited ("Draw · 20 winners", "40 spots"). */
  spots: string | null;
  /** Fair entry: limited spots, one real person each. Shown first. */
  fair: boolean;
};

const template = (id: string, name: string, description: string, icon: LucideIcon): Template => {
  const document = TEMPLATE_DOCUMENTS[id]!;
  const doc = document();
  const { draw, responseLimit } = doc.settings;
  const spots = draw ? `Draw · ${draw.winners} ${draw.winners === 1 ? 'winner' : 'winners'}` : responseLimit ? `${responseLimit} spots, first come` : null;
  return { id, name, description, icon, document, checks: checksOf(doc).map((c) => c.kind), spots, fair: spots !== null };
};

export const TEMPLATES: readonly Template[] = [
  template('ticket-lottery', 'Ticket lottery', 'Tickets drawn by Midnight after entries close. One entry per real person; nobody can rig it.', TicketIcon),
  template('limited-drop', 'Limited drop', 'Merch or sneakers for fans, not resellers. Over 18s, one entry each, drawn fairly.', ShoppingBagIcon),
  template('beta-spots', 'Beta testers', 'A fixed number of spots, first come, one per person.', FlaskConicalIcon),
  template('workshop', 'Workshop seats', 'Seats for an event or class, first come, one each.', PresentationIcon),
  template('giveaway', 'Giveaway', 'A few winners from real people in the countries you choose.', GiftIcon),
  template('blank', 'Blank form', 'Start from nothing and add the questions and checks you need.', FilePlus2Icon),
  template('waitlist', 'Waitlist', 'Sign-ups from real people, one each, so bots can’t jump the queue.', HourglassIcon),
  template('allowlist', 'Allowlist sign-up', 'Take wallet addresses only from people who pass your checks.', ListChecksIcon),
  template('application', 'Application', 'Grants, ambassadors and fellowships, with one application per person.', FilePenLineIcon),
  template('rsvp', 'Event RSVP', 'Guest lists for over-18 events, with nobody’s birthday shared.', CalendarCheckIcon),
  template('team-feedback', 'Anonymous team feedback', 'Only your team can answer, and you never learn who said what.', MessageSquareLockIcon),
  template('survey', 'Community survey', 'One answer per holder of your token.', ChartBarIcon),
  template('airdrop', 'Airdrop eligibility', 'Real, unique people from allowed countries who aren’t on sanctions lists.', GiftIcon),
];

/** Fair-entry templates first: what onboarding offers as a first form. */
export const FAIR_TEMPLATES = TEMPLATES.filter((t) => t.fair);
