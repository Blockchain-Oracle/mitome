// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// "Add to calendar": Google Calendar, Apple Calendar (an .ics file, which every
// other calendar app opens too) and Outlook. Styled with the current colour, so
// it fits a form's own theme as well as the app.
import { useEffect, useRef, useState } from 'react';
import { CalendarIcon, CalendarPlusIcon, ChevronDownIcon } from 'lucide-react';
import { siApple, siGooglecalendar } from 'simple-icons';
import { cn } from '@mitome/ui/lib/utils';
import { downloadCalendar, googleCalendarUrl, outlookCalendarUrl, type CalendarEntry } from './event';

const Brand = ({ icon }: { icon: { path: string; title: string } }) => (
  <svg viewBox="0 0 24 24" className="size-4 shrink-0 fill-current" aria-hidden>
    <path d={icon.path} />
  </svg>
);

/** `side`: open upward where the button sits at the bottom of a card that clips (the ticket). */
export function AddToCalendar({ entry, className, size = 'md', side = 'bottom' }: { entry: CalendarEntry; className?: string; size?: 'sm' | 'md'; side?: 'top' | 'bottom' }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);
  const item = 'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm hover:bg-current/[0.06] focus-visible:bg-current/[0.06] focus-visible:outline-none';
  return (
    <div ref={box} className={cn('relative inline-block', className)}>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn(
          'inline-flex items-center gap-1.5 rounded-[var(--form-radius,0.5rem)] border border-current/15 font-medium transition-colors hover:bg-current/[0.05]',
          size === 'sm' ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm',
        )}
      >
        <CalendarPlusIcon className={size === 'sm' ? 'size-3.5' : 'size-4'} />
        Add to calendar
        <ChevronDownIcon className={cn('opacity-60 transition-transform', size === 'sm' ? 'size-3' : 'size-3.5', open && 'rotate-180')} />
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            'absolute left-0 z-30 w-60 rounded-lg bg-[var(--form-bg,var(--popover))] p-1 text-current shadow-lg ring-1 ring-current/15',
            side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
          )}
        >
          <a role="menuitem" className={item} href={googleCalendarUrl(entry)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
            <Brand icon={siGooglecalendar} /> Google Calendar
          </a>
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              downloadCalendar(entry);
              setOpen(false);
            }}
          >
            <Brand icon={siApple} /> Apple Calendar
          </button>
          <a role="menuitem" className={item} href={outlookCalendarUrl(entry)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
            <CalendarIcon className="size-4 shrink-0" /> Outlook
          </a>
          <button
            role="menuitem"
            type="button"
            className={cn(item, 'opacity-70')}
            onClick={() => {
              downloadCalendar(entry);
              setOpen(false);
            }}
          >
            <CalendarPlusIcon className="size-4 shrink-0" /> Other calendar (.ics)
          </button>
        </div>
      )}
    </div>
  );
}
