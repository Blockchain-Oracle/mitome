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
  PartyPopperIcon,
  UsersIcon,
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

export type TemplateCategory = 'events' | 'fair' | 'signups' | 'feedback';
export const CATEGORIES: { id: TemplateCategory; label: string; description: string }[] = [
  { id: 'events', label: 'Events', description: 'RSVPs, seats and parties. Each spot comes with a ticket you scan at the door.' },
  { id: 'fair', label: 'Fair entry', description: 'Drops, giveaways and beta spots: one real person, one entry, by first come or a draw nobody can rig.' },
  { id: 'signups', label: 'Sign-ups', description: 'Waitlists, allowlists and applications from real, unique people.' },
  { id: 'feedback', label: 'Feedback', description: 'Honest answers from the right people, without learning who said what.' },
];

export type Template = {
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  category: TemplateCategory | null;
  /** The card's cover (one of Mitome's own, in public/covers). */
  cover: string;
  /** Each spot gets a ticket for the door. */
  tickets: boolean;
  document: () => FormDocument;
  /** Read from the template's own document, so the card can't drift from it. */
  checks: CheckKind[];
  /** How spots are handed out, if they're limited ("Draw · 20 winners", "40 spots"). */
  spots: string | null;
  /** Fair entry: limited spots, one real person each. Shown first. */
  fair: boolean;
};

const template = (id: string, name: string, description: string, icon: LucideIcon, category: TemplateCategory | null, cover: string): Template => {
  const document = TEMPLATE_DOCUMENTS[id]!;
  const doc = document();
  const { draw, responseLimit } = doc.settings;
  const spots = draw ? `Draw · ${draw.winners} ${draw.winners === 1 ? 'winner' : 'winners'}` : responseLimit ? `${responseLimit} spots, first come` : null;
  return {
    id,
    name,
    description,
    icon,
    category,
    cover: doc.theme.coverImageUrl ?? cover,
    tickets: doc.settings.tickets,
    document,
    checks: checksOf(doc).map((c) => c.kind),
    spots,
    fair: spots !== null,
  };
};

export const TEMPLATES: readonly Template[] = [
  template('rsvp', 'Event RSVP', 'An over-18 night: name, guest, food needs, age proven without a birthday, a ticket that admits two.', CalendarCheckIcon, 'events', '/covers/asanoha-shu.svg'),
  template('meetup', 'Meetup', 'First-come seats for a community night, with a ticket for the door. No proof needed.', UsersIcon, 'events', '/covers/ichimatsu-night.svg'),
  template('launch-party', 'Launch party', 'More fans than room: over 18s, one entry each, 200 winners drawn fairly, each ticket admits two.', PartyPopperIcon, 'events', '/covers/seigaiha-night.svg'),
  template('ticket-lottery', 'Ticket lottery', 'Tickets drawn by Midnight after entries close. One entry per real person; nobody can rig it.', TicketIcon, 'events', '/covers/uroko-shu.svg'),
  template('workshop', 'Workshop seats', '30 seats for a class, first come, with a ticket for the door. No proof needed.', PresentationIcon, 'events', '/covers/kikko-ink.svg'),
  template('limited-drop', 'Limited drop', 'Merch or sneakers for fans, not resellers: one entry per real person, drawn fairly.', ShoppingBagIcon, 'fair', '/covers/seigaiha-kon.svg'),
  template('giveaway', 'Giveaway', 'A few winners from real people in the countries you allow.', GiftIcon, 'fair', '/covers/shippo-ink.svg'),
  template('vote', 'Community vote', 'One real person, one vote, and nobody sees who voted for what.', ListChecksIcon, 'fair', '/covers/asanoha-night.svg'),
  template('beta-spots', 'Beta testers', '40 spots, first come, one per real person.', FlaskConicalIcon, 'fair', '/covers/asanoha-night.svg'),
  template('airdrop', 'Airdrop eligibility', 'One claim per real person, screened against sanctions lists, with the wallet to send to.', GiftIcon, 'fair', '/covers/uroko-shu.svg'),
  template('waitlist', 'Waitlist', 'Sign-ups from real people, one each, so bots can’t jump the queue.', HourglassIcon, 'signups', '/covers/kikko-ink.svg'),
  template('application', 'Grant application', 'One application per person from an allowed country: who, what, how much.', FilePenLineIcon, 'signups', '/covers/shippo-ink.svg'),
  template('team-feedback', 'Anonymous team feedback', 'Only your team can answer (work email), and you never learn who said what.', MessageSquareLockIcon, 'feedback', '/covers/ichimatsu-night.svg'),
  template('survey', 'Token holder survey', 'One answer per holder of your token.', ChartBarIcon, 'feedback', '/covers/asanoha-shu.svg'),
  template('blank', 'Blank form', 'Start from nothing and add the questions and checks you need.', FilePlus2Icon, null, ''),
];

/** What onboarding and an empty forms list offer as a first form: the things Mitome does best. */
const STARTERS = ['rsvp', 'ticket-lottery', 'vote', 'limited-drop', 'workshop', 'meetup'];
export const STARTER_TEMPLATES = STARTERS.map((id) => TEMPLATES.find((t) => t.id === id)!);
