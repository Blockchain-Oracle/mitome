// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// "Questions? Contact the organiser": an email becomes a mail link, a web
// address a link, anything else (a handle, a phone number) plain text.
import { MessageCircleIcon } from 'lucide-react';

export function contactHref(contact: string): string | null {
  const c = contact.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) return `mailto:${c}`;
  if (/^https?:\/\/\S+$/i.test(c)) return c;
  return null;
}

export function ContactOrganiser({ contact, className }: { contact: string; className?: string }) {
  const href = contactHref(contact);
  return (
    <p className={`flex items-start gap-2 text-sm ${className ?? ''}`}>
      <MessageCircleIcon className="mt-0.5 size-4 shrink-0 opacity-60" />
      <span>
        <span className="opacity-70">Questions? Contact the organiser: </span>
        {href ? (
          <a href={href} target={href.startsWith('http') ? '_blank' : undefined} rel="noreferrer" className="font-medium underline underline-offset-4 decoration-current/30 hover:decoration-current">
            {contact}
          </a>
        ) : (
          <span className="font-medium">{contact}</span>
        )}
      </span>
    </p>
  );
}
