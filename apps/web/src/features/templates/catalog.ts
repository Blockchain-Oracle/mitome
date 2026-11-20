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

/** The checks a form can ask for (the verification blocks), in plain words. */
export const CHECKS = {
  age: 'Minimum age',
  country: 'Country',
  person: 'Real person',
  identity: 'Identity check',
  emailDomain: 'Work email',
  emailList: 'On your email list',
  account: 'GitHub, Discord or X',
  token: 'Holds a token',
  walletList: 'On your wallet list',
} as const;
export type CheckId = keyof typeof CHECKS;

export type Template = {
  id: string;
  name: string;
  description: string;
  icon: LucideIcon;
  checks: readonly CheckId[];
};

export const TEMPLATES: readonly Template[] = [
  { id: 'blank', name: 'Blank form', description: 'Start from nothing and add the questions and checks you need.', icon: FilePlus2Icon, checks: [] },
  { id: 'waitlist', name: 'Waitlist', description: 'Sign-ups from real people, one each, so bots can’t jump the queue.', icon: HourglassIcon, checks: ['person'] },
  {
    id: 'allowlist',
    name: 'Allowlist sign-up',
    description: 'Take wallet addresses only from people who pass your checks.',
    icon: ListChecksIcon,
    checks: ['person', 'country', 'identity'],
  },
  { id: 'beta', name: 'Beta testers', description: 'Recruit testers from your GitHub or Discord community.', icon: FlaskConicalIcon, checks: ['account'] },
  {
    id: 'application',
    name: 'Application',
    description: 'Grants, ambassadors and fellowships, with one application per person.',
    icon: FilePenLineIcon,
    checks: ['person', 'country'],
  },
  { id: 'rsvp', name: 'Event RSVP', description: 'Guest lists for over-18 events, matched to your invite list.', icon: CalendarCheckIcon, checks: ['age', 'emailList'] },
  {
    id: 'team-feedback',
    name: 'Anonymous team feedback',
    description: 'Only your team can answer, and nobody learns who said what.',
    icon: MessageSquareLockIcon,
    checks: ['emailDomain'],
  },
  { id: 'survey', name: 'Community survey', description: 'One answer per holder of your token or NFT.', icon: ChartBarIcon, checks: ['token'] },
  {
    id: 'airdrop',
    name: 'Airdrop eligibility',
    description: 'Real, unique people from allowed countries who aren’t on sanctions lists.',
    icon: GiftIcon,
    checks: ['person', 'country', 'identity'],
  },
];
