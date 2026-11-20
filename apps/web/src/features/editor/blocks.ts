// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Every kind of block the editor can add: its label, icon, menu group and a
// fresh instance with sensible defaults.
import {
  AlignLeftIcon,
  AtSignIcon,
  CakeIcon,
  CalendarIcon,
  ChevronDownIcon,
  CircleDotIcon,
  CoinsIcon,
  FileCheck2Icon,
  GaugeIcon,
  GlobeIcon,
  HashIcon,
  IdCardIcon,
  LinkIcon,
  MailCheckIcon,
  PaperclipIcon,
  PhoneIcon,
  QuoteIcon,
  ScanFaceIcon,
  SquareCheckIcon,
  StarIcon,
  ToggleLeftIcon,
  TypeIcon,
  UserCheckIcon,
  WalletIcon,
  type LucideIcon,
} from 'lucide-react';
import type { Block, CheckKind, QuestionType } from '@mitome/form-schema';

export type BlockKind = QuestionType | 'statement' | `check:${CheckKind}`;
export type BlockGroup = 'Text' | 'Choices' | 'Scales' | 'Other' | 'Checks';

export interface BlockSpec {
  kind: BlockKind;
  label: string;
  hint: string;
  icon: LucideIcon;
  group: BlockGroup;
  create: (newId: (prefix: string) => string) => Block;
}

const question = (type: QuestionType, title: string, extra: Record<string, unknown> = {}) => (newId: (p: string) => string) =>
  ({ id: newId('q'), type, title, required: false, ...extra }) as Block;

const choices = (newId: (p: string) => string) => [
  { id: newId('c'), label: 'First choice' },
  { id: newId('c'), label: 'Second choice' },
];

const check = (kind: CheckKind, title: string, description: string, config: Record<string, unknown> = {}) => (newId: (p: string) => string) =>
  ({ id: newId('v'), type: 'verification', title, description, check: { kind, ...config } }) as Block;

export const BLOCKS: BlockSpec[] = [
  { kind: 'short_text', label: 'Short text', hint: 'A name, a handle, one line', icon: TypeIcon, group: 'Text', create: question('short_text', 'Your question') },
  { kind: 'long_text', label: 'Long text', hint: 'Room for a few paragraphs', icon: AlignLeftIcon, group: 'Text', create: question('long_text', 'Your question') },
  { kind: 'email', label: 'Email', hint: 'Checked for a valid address', icon: AtSignIcon, group: 'Text', create: question('email', 'Your email') },
  { kind: 'phone', label: 'Phone', hint: 'With country code', icon: PhoneIcon, group: 'Text', create: question('phone', 'Your phone number') },
  { kind: 'url', label: 'Website', hint: 'A link', icon: LinkIcon, group: 'Text', create: question('url', 'Link') },
  { kind: 'number', label: 'Number', hint: 'Amounts, counts', icon: HashIcon, group: 'Text', create: question('number', 'How many?') },
  {
    kind: 'single_choice',
    label: 'Single choice',
    hint: 'Pick one',
    icon: CircleDotIcon,
    group: 'Choices',
    create: (n) => question('single_choice', 'Pick one', { choices: choices(n), allowOther: false, shuffle: false })(n),
  },
  {
    kind: 'multiple_choice',
    label: 'Multiple choice',
    hint: 'Pick any',
    icon: SquareCheckIcon,
    group: 'Choices',
    create: (n) => question('multiple_choice', 'Pick any that apply', { choices: choices(n), allowOther: false, shuffle: false })(n),
  },
  { kind: 'dropdown', label: 'Dropdown', hint: 'A long list of options', icon: ChevronDownIcon, group: 'Choices', create: (n) => question('dropdown', 'Choose one', { choices: choices(n) })(n) },
  { kind: 'yes_no', label: 'Yes / no', hint: 'Two buttons', icon: ToggleLeftIcon, group: 'Choices', create: question('yes_no', 'Yes or no?') },
  { kind: 'rating', label: 'Rating', hint: 'Stars out of 5', icon: StarIcon, group: 'Scales', create: question('rating', 'How would you rate it?', { steps: 5, shape: 'star' }) },
  {
    kind: 'opinion_scale',
    label: 'Opinion scale',
    hint: '0 to 10, like NPS',
    icon: GaugeIcon,
    group: 'Scales',
    create: question('opinion_scale', 'How likely are you to recommend us?', { from: 0, to: 10, labels: { start: 'Not likely', end: 'Very likely' } }),
  },
  { kind: 'date', label: 'Date', hint: 'Day, month, year', icon: CalendarIcon, group: 'Other', create: question('date', 'Pick a date', { format: 'DMY' }) },
  { kind: 'file_upload', label: 'File upload', hint: 'Encrypted before it leaves the browser', icon: PaperclipIcon, group: 'Other', create: question('file_upload', 'Upload a file', { accept: [] }) },
  { kind: 'consent', label: 'Consent', hint: 'A box to tick', icon: FileCheck2Icon, group: 'Other', create: question('consent', 'Terms', { statement: 'I agree to the terms.', required: true }) },
  { kind: 'statement', label: 'Statement', hint: 'Text between questions', icon: QuoteIcon, group: 'Other', create: (n) => ({ id: n('s'), type: 'statement', title: 'A few words before the next part' }) as Block },
  { kind: 'check:age', label: 'Minimum age', hint: 'Proven with a passport, birthday stays private', icon: CakeIcon, group: 'Checks', create: check('age', 'Confirm you are 18 or older', 'Only "yes" is shared, never your date of birth.', { minAge: 18 }) },
  {
    kind: 'check:country',
    label: 'Country',
    hint: 'Allow or block nationalities',
    icon: GlobeIcon,
    group: 'Checks',
    create: check('country', 'Confirm where you are from', 'Only whether your country is allowed is shared.', { mode: 'block', countries: ['PRK'] }),
  },
  { kind: 'check:person', label: 'Real person', hint: 'One answer per human', icon: ScanFaceIcon, group: 'Checks', create: check('person', 'Confirm you are a real person', 'Scan your passport or ID with the ZKPassport app. Nothing on it is shared.') },
  {
    kind: 'check:identity',
    label: 'Identity check',
    hint: 'Valid document, sanctions, face match',
    icon: IdCardIcon,
    group: 'Checks',
    create: check('identity', 'Confirm your identity', 'A valid document, checked against sanctions lists. Your name and number stay with you.', { sanctions: true, faceMatch: false }),
  },
  {
    kind: 'check:email',
    label: 'Email',
    hint: 'At your domain, or on your list',
    icon: MailCheckIcon,
    group: 'Checks',
    create: check('email', 'Confirm your work email', "We'll send a code. The answer isn't linked to your address.", { mode: 'domain', domains: [] }),
  },
  {
    kind: 'check:account',
    label: 'Online account',
    hint: 'GitHub, Discord or X',
    icon: UserCheckIcon,
    group: 'Checks',
    create: check('account', 'Connect your account', 'Only that you have an account is shared.', { providers: ['github'] }),
  },
  {
    kind: 'check:token',
    label: 'Holds a token',
    hint: 'ERC-20 or NFT on Ethereum or Base',
    icon: CoinsIcon,
    group: 'Checks',
    create: check('token', 'Hold our token', 'Sign a free message with your wallet. Nothing moves.', {
      chain: 'base',
      standard: 'erc20',
      contract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
      minBalance: '1000000',
      label: 'USDC',
    }),
  },
  { kind: 'check:wallet', label: 'Wallet list', hint: 'Only wallets you list', icon: WalletIcon, group: 'Checks', create: check('wallet', 'Connect a wallet on our list', 'Sign a free message with your wallet. Nothing moves.') },
];

export const BLOCK_GROUPS: BlockGroup[] = ['Text', 'Choices', 'Scales', 'Other', 'Checks'];

export const kindOf = (b: Block): BlockKind => (b.type === 'verification' ? `check:${b.check.kind}` : b.type);
export const specOf = (b: Block): BlockSpec => BLOCKS.find((s) => s.kind === kindOf(b))!;

let seq = 0;
export const newBlockId = (prefix: string) => `${prefix}_${Date.now().toString(36)}${(seq++).toString(36)}`;
