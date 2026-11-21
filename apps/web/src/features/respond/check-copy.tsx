// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// What each check tells the form owner, and what it keeps private, in the
// person's words. Shared by the respondent page and the editor's canvas.
import { ShieldCheckIcon, XIcon } from 'lucide-react';
import { countryName, type Check } from '@mitome/form-schema';

const providerName = (p: string) => (p === 'x' ? 'X' : p[0]!.toUpperCase() + p.slice(1));

const countryList = (codes: string[]) =>
  codes
    .slice(0, 3)
    .map((x) => countryName(x))
    .join(', ') + (codes.length > 3 ? ` and ${codes.length - 3} more` : '');

export function checkCopy(c: Check): { shared: string; kept: string; action: string } {
  switch (c.kind) {
    case 'age':
      return { shared: `You are ${c.minAge} or older`, kept: 'Your date of birth, name and document', action: 'Verify with ZKPassport' };
    case 'country':
      return {
        shared: c.mode === 'allow' ? `You are from ${countryList(c.countries)}` : `You are not from ${countryList(c.countries)}`,
        kept: 'Your nationality, name and document',
        action: 'Verify with ZKPassport',
      };
    case 'person':
      return { shared: 'You are a real person, answering once', kept: 'Who you are', action: 'Verify with ZKPassport' };
    case 'identity':
      return {
        shared: c.sanctions ? 'Your document is valid and not on sanctions lists' : 'Your document is valid',
        kept: 'Your name, document number and photo',
        action: 'Verify with ZKPassport',
      };
    case 'email':
      return {
        shared: c.mode === 'domain' ? `Your email is at ${c.domains?.join(', ') || '…'}` : `Your email is on “${c.list?.name ?? '…'}”`,
        kept: 'Your email address',
        action: 'Send me a code',
      };
    case 'account':
      return {
        shared: `You have a ${c.providers.map(providerName).join(' or ')} account${c.list ? ` on “${c.list.name}”` : ''}`,
        kept: 'Which account it is',
        action: 'Connect account',
      };
    case 'token':
      return { shared: `You hold ${c.label}`, kept: 'Your wallet address and balance', action: 'Connect wallet' };
    case 'wallet':
      return { shared: `Your wallet is on “${c.list.name}”`, kept: 'Which wallet it is', action: 'Connect wallet' };
  }
}

export function CheckFacts({ check }: { check: Check }) {
  const s = checkCopy(check);
  return (
    <div className="space-y-2 rounded-[var(--form-radius)] border border-current/15 p-4 text-sm">
      <p className="flex items-start gap-2">
        <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-[#0070f3]" />
        <span>
          <span className="opacity-60">The form learns: </span>
          {s.shared}
        </span>
      </p>
      <p className="flex items-start gap-2 opacity-60">
        <XIcon className="mt-0.5 size-4 shrink-0" />
        <span>Never shared: {s.kept}</span>
      </p>
    </div>
  );
}

export { providerName };
