// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// An event's date in words, calendar links (Google, Outlook, an .ics file for
// Apple and the rest) and a map link. No dependencies, so the form page can use
// them without loading ticket code. Zone maths is shared with the API (form-schema).
import { isKnownZone, zoneOffset } from '@mitome/form-schema';
import type { EventDetails } from '@/features/respond/types';

const icsDate = (unix: number) => new Date(unix * 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
/** An event with no end is an hour long in calendars. */
const endOf = (event: EventDetails) => event.endsAt ?? event.startsAt + 3600;

/** What goes in a calendar entry: the title, the event, a link back (the form, or the ticket) and a line about it. */
export interface CalendarEntry {
  title: string;
  event: EventDetails;
  url: string;
  /** "Your ticket: …" or "Get your spot: …". */
  note: string;
}

/** Google Calendar's "add event" page, filled in. */
export const googleCalendarUrl = (e: CalendarEntry) =>
  `https://calendar.google.com/calendar/render?${new URLSearchParams({
    action: 'TEMPLATE',
    text: e.title,
    dates: `${icsDate(e.event.startsAt)}/${icsDate(endOf(e.event))}`,
    details: `${e.note} ${e.url}`,
    ...(e.event.place ? { location: e.event.place } : {}),
    ...(usableZone(e.event.timeZone) ? { ctz: e.event.timeZone! } : {}),
  })}`;

/** Outlook on the web's "new event" page, filled in (personal and work accounts both open it). */
export const outlookCalendarUrl = (e: CalendarEntry) =>
  `https://outlook.live.com/calendar/0/action/compose?${new URLSearchParams({
    rru: 'addevent',
    subject: e.title,
    startdt: new Date(e.event.startsAt * 1000).toISOString(),
    enddt: new Date(endOf(e.event) * 1000).toISOString(),
    body: `${e.note} ${e.url}`,
    ...(e.event.place ? { location: e.event.place } : {}),
  })}`;

/** Downloads an .ics file: Apple Calendar, and any other calendar app, opens it. */
export function downloadCalendar(e: CalendarEntry) {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Mitome//Event//EN',
    'BEGIN:VEVENT',
    `UID:${e.event.startsAt}-${encodeURIComponent(e.url)}@mitome`,
    `DTSTAMP:${icsDate(Math.floor(Date.now() / 1000))}`,
    `DTSTART:${icsDate(e.event.startsAt)}`,
    `DTEND:${icsDate(endOf(e.event))}`,
    `SUMMARY:${icsText(e.title)}`,
    e.event.place ? `LOCATION:${icsText(e.event.place)}` : '',
    `DESCRIPTION:${icsText(`${e.note} ${e.url}`)}`,
    `URL:${e.url}`,
    // A reminder the day before and an hour before.
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:Tomorrow',
    'TRIGGER:-P1D',
    'END:VALARM',
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'DESCRIPTION:In an hour',
    'TRIGGER:-PT1H',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
  a.download = `${e.title.replace(/[^\w\- ]+/g, '').trim() || 'event'}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** A map search for the place (unless it's online). */
export const mapsUrl = (place: string) => (/^online$/i.test(place.trim()) ? null : `https://www.google.com/maps/search/?${new URLSearchParams({ api: '1', query: place })}`);

/** "WAT", "GMT+9", "CET": the zone's short name at that moment. */
const zoneName = (timeZone: string, at: Date) =>
  new Intl.DateTimeFormat(undefined, { timeZone, timeZoneName: 'short' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? timeZone;

/** A zone this browser knows (a form from elsewhere may name one it doesn't). */
export const usableZone = (timeZone?: string) => (isKnownZone(timeZone) ? timeZone : undefined);

/** This browser's own zone, which the editor records with an event's times. */
export const browserTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Every zone this browser knows, for the editor's picker. */
export const allTimeZones = (): string[] => (typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [browserTimeZone()]);

/** "Lagos (GMT+1)", "New York (GMT-5)": how people name a zone, with its offset now. */
export function zoneLabel(timeZone: string, at = new Date()): string {
  const city = timeZone.split('/').pop()!.replace(/_/g, ' ');
  const offset =
    new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'shortOffset' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value ?? '';
  return offset && offset !== city ? `${city} (${offset})` : city;
}

/**
 * "Sat 12 Dec, 19:00 – 23:00 WAT", in the organiser's zone, plus "(20:00 your time)" when the viewer's clock
 * differs. Without a zone (older forms), the viewer's own time, unlabelled.
 */
export function eventWhen(event: EventDetails): string {
  const tz = usableZone(event.timeZone);
  const start = new Date(event.startsAt * 1000);
  const end = event.endsAt ? new Date(event.endsAt * 1000) : null;
  const dayOf = (d: Date, zone?: string) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: zone });
  const timeOf = (d: Date, zone?: string) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', timeZone: zone });
  const range = (zone?: string) => {
    if (!end) return `${dayOf(start, zone)}, ${timeOf(start, zone)}`;
    const sameDay = dayOf(end, zone) === dayOf(start, zone);
    return sameDay
      ? `${dayOf(start, zone)}, ${timeOf(start, zone)} – ${timeOf(end, zone)}`
      : `${dayOf(start, zone)}, ${timeOf(start, zone)} – ${end.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: zone })} ${timeOf(end, zone)}`;
  };
  if (!tz) return range();
  const label = `${range(tz)} ${zoneName(tz, start)}`;
  const mine = -start.getTimezoneOffset();
  if (zoneOffset(tz, start) === mine) return label;
  const sameDayHere = dayOf(start) === dayOf(start, tz);
  return `${label} (${sameDayHere ? timeOf(start) : `${dayOf(start)}, ${timeOf(start)}`} your time)`;
}
