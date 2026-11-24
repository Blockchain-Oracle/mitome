// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// An event's date in words and as a calendar file. No dependencies, so the
// form page can show "Sat 5 Dec, 19:00 – 22:30" without loading ticket code.
import type { EventDetails } from '@/features/respond/types';

const icsDate = (unix: number) => new Date(unix * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');

/** Downloads an .ics file for the event (an hour long if it has no end). */
export function downloadCalendar(title: string, event: EventDetails, url: string) {
  const end = event.endsAt ?? event.startsAt + 3600;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mitome//Ticket//EN',
    'BEGIN:VEVENT',
    `UID:${event.startsAt}-${encodeURIComponent(url)}@mitome`,
    `DTSTAMP:${icsDate(Math.floor(Date.now() / 1000))}`,
    `DTSTART:${icsDate(event.startsAt)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(title)}`,
    event.place ? `LOCATION:${icsText(event.place)}` : '',
    `DESCRIPTION:${icsText(`Your ticket: ${url}`)}`,
    `URL:${url}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `${title.replace(/[^\w\- ]+/g, '').trim() || 'event'}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** "Sat 12 Dec, 19:00 – 23:00". */
export function eventWhen(event: EventDetails): string {
  const start = new Date(event.startsAt * 1000);
  const day = start.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const time = (d: Date) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
  if (!event.endsAt) return `${day}, ${time(start)}`;
  const end = new Date(event.endsAt * 1000);
  const sameDay = end.toDateString() === start.toDateString();
  return sameDay ? `${day}, ${time(start)} – ${time(end)}` : `${day}, ${time(start)} – ${end.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${time(end)}`;
}
