// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Clock times in a named zone (IANA, e.g. "Africa/Lagos"), DST-aware. An event's times are stored as Unix
// seconds plus the organiser's zone; people type and read them as the clock reads there ("19:00").

/** Minutes `timeZone` is ahead of UTC at a moment. */
export function zoneOffset(timeZone: string, at: Date): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' })
      .formatToParts(at)
      .map((x) => [x.type, x.value]),
  );
  return Math.round((Date.UTC(+p['year']!, +p['month']! - 1, +p['day']!, +p['hour']!, +p['minute']!, +p['second']!) - at.getTime()) / 60_000);
}

/** Whether this runtime knows the zone (forms can come from anywhere). */
export function isKnownZone(timeZone: string | undefined): timeZone is string {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** "2026-12-12T19:00": how `timeZone`'s clock reads at a moment (the format of a datetime-local input). */
export function toWallClock(unix: number | undefined, timeZone: string): string {
  if (!unix) return '';
  const at = new Date(unix * 1000);
  return new Date(at.getTime() + zoneOffset(timeZone, at) * 60_000).toISOString().slice(0, 16);
}

/**
 * The moment `timeZone`'s clock reads "2026-12-12T19:00" (seconds are ignored). Checked twice, so a DST change
 * between the guess and the answer still lands right; in the repeated autumn hour, the first one.
 */
export function fromWallClock(value: string, timeZone: string): number | undefined {
  const wall = Date.parse(`${value.slice(0, 16)}:00Z`);
  if (Number.isNaN(wall)) return undefined;
  let at = wall - zoneOffset(timeZone, new Date(wall)) * 60_000;
  at = wall - zoneOffset(timeZone, new Date(at)) * 60_000;
  return Math.floor(at / 1000);
}
