// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The guest list (Luma's Guests tab, Refero cac2cc1c): who holds a spot, who won, who claimed, who's in, with
// names and emails from the answers this browser opened. Names never reach Mitome's server or the door; the
// team finds someone here (a dead phone at the door) and checks them in by hand.
import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRightIcon, CheckIcon, CopyIcon, DownloadIcon, SearchIcon, Undo2Icon, UsersIcon } from 'lucide-react';
import { entryLabel } from '@mitome/contract/draw';
import type { Block, FormDocument } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Spinner } from '@mitome/ui/components/spinner';
import { cn } from '@mitome/ui/lib/utils';
import { api } from '@/lib/api';
import { downloadCsv, toCsvRows } from './csv';
import { answerText, questionsOf } from './summarize';
import { resultKeys, type Response } from './use-results';

type Filter = 'all' | 'in' | 'waiting' | 'won' | 'lost';

export interface Guest {
  response: Response;
  entry: string;
  name: string;
  email: string;
  /** Holds a ticket (or a spot): every recorded entry, or the draw's winners. */
  holds: boolean;
  state: 'in' | 'holds' | 'won' | 'lost' | 'waiting';
}

/** Which question names a person and which gives their email: the one titled like a name, else the first text one. */
export function guestFields(doc: FormDocument) {
  const qs = questionsOf(doc);
  const texts = qs.filter((q) => q.type === 'short_text');
  const name = texts.find((q) => /\bname\b|call you/i.test(q.title)) ?? texts[0];
  const email = qs.find((q) => q.type === 'email');
  return { name, email };
}

const text = (b: Block | undefined, r: Response) => (b && r.payload ? answerText(b, r.payload.answers[b.id]) : '');

export function toGuests(doc: FormDocument, responses: Response[]): Guest[] {
  const { name, email } = guestFields(doc);
  const draw = Boolean(doc.settings.draw);
  return responses.map((r) => {
    const s = r.submission;
    const holds = draw ? s.won === true : true;
    const state = s.checkedInAt ? 'in' : draw ? (s.won === null ? 'waiting' : s.won ? 'won' : 'lost') : 'holds';
    return { response: r, entry: entryLabel(BigInt(s.nullifier)), name: text(name, r), email: text(email, r), holds, state };
  });
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export function GuestsView({ doc, formId, responses }: { doc: FormDocument; formId: string; responses: Response[] }) {
  const queryClient = useQueryClient();
  const guests = useMemo(() => toGuests(doc, responses), [doc, responses]);
  const { email } = guestFields(doc);
  const draw = Boolean(doc.settings.draw);
  const tickets = Boolean(doc.settings.tickets);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [copied, setCopied] = useState(false);

  const refresh = () => queryClient.invalidateQueries({ queryKey: resultKeys.submissions(formId) });
  const checkIn = useMutation({
    mutationFn: (nullifier: string) => api(`/api/forms/${formId}/check-ins/${nullifier}`, { method: 'POST' }),
    onSuccess: refresh,
  });
  const undo = useMutation({
    mutationFn: (nullifier: string) => api(`/api/forms/${formId}/check-ins/${nullifier}`, { method: 'DELETE' }),
    onSuccess: refresh,
  });

  const counts = {
    all: guests.length,
    in: guests.filter((g) => g.state === 'in').length,
    waiting: guests.filter((g) => g.holds && g.state !== 'in').length,
    won: guests.filter((g) => g.response.submission.won === true).length,
    lost: guests.filter((g) => g.response.submission.won === false).length,
  };
  const guestsIn = guests.reduce((n, g) => n + g.response.submission.guestsIn, 0);
  const q = search.trim().toLowerCase();
  const shown = guests.filter(
    (g) =>
      (filter === 'all' ||
        (filter === 'in' && g.state === 'in') ||
        (filter === 'waiting' && g.holds && g.state !== 'in') ||
        (filter === 'won' && g.response.submission.won === true) ||
        (filter === 'lost' && g.response.submission.won === false)) &&
      (!q || g.name.toLowerCase().includes(q) || g.email.toLowerCase().includes(q) || g.entry.includes(q)),
  );
  const emails = [...new Set(shown.map((g) => g.email).filter(Boolean))];

  const filters: { id: Filter; label: string; n: number }[] = [
    { id: 'all', label: draw ? 'Entered' : 'All', n: counts.all },
    ...(draw ? [{ id: 'won' as const, label: 'Won', n: counts.won }, { id: 'lost' as const, label: 'Not drawn', n: counts.lost }] : []),
    ...(tickets ? [{ id: 'in' as const, label: 'Checked in', n: counts.in }, { id: 'waiting' as const, label: 'Not in yet', n: counts.waiting }] : []),
  ];

  return (
    <section className="mx-auto w-full max-w-6xl space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2.5">
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-subtle-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={email ? 'Search name, email or entry' : 'Search name or entry'} className="pl-8" aria-label="Search guests" />
        </div>
        <nav className="flex flex-wrap items-center gap-1" aria-label="Filter guests">
          {filters.map((f) => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              aria-pressed={filter === f.id}
              className={cn(
                'rounded-full border px-3 py-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground',
                filter === f.id && 'border-foreground/20 bg-background font-medium text-foreground shadow-xs',
              )}
            >
              {f.label} <span className="tabular-nums opacity-60">{f.n}</span>
            </button>
          ))}
        </nav>
        <div className="flex items-center gap-2 sm:ml-auto">
          {email && (
            <Button
              variant="outline"
              size="sm"
              disabled={!emails.length}
              title="Every email in this list, ready to paste into Bcc"
              onClick={() =>
                void navigator.clipboard.writeText(emails.join(', ')).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1600);
                })
              }
            >
              {copied ? <CheckIcon /> : <CopyIcon />}
              {copied ? `${emails.length} copied` : 'Copy emails'}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            disabled={!shown.length}
            onClick={() => downloadCsv(`${doc.title.replace(/[^\w-]+/g, '-').toLowerCase()}-guests.csv`, guestsCsv(shown, { draw, tickets }))}
          >
            <DownloadIcon />
            Guest list
          </Button>
        </div>
      </div>

      {tickets && (
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">{counts.in}</span> of {draw ? counts.won : counts.all} checked in
          {guestsIn > 0 && <>, with {guestsIn} {guestsIn === 1 ? 'guest' : 'guests'}</>}. Names come from answers opened in this browser; the door only sees entry numbers.{' '}
          {/* On the day, this is where the team looks: the scanner is one press away, not only under Share. */}
          <Link to="/check-in/$formId" params={{ formId }} className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline focus-visible:underline">
            Open check-in <ArrowRightIcon className="size-3.5" />
          </Link>
        </p>
      )}

      {shown.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border bg-background p-10 text-center">
          <UsersIcon className="size-6 text-subtle-foreground" />
          <p className="text-sm font-medium">{q ? 'Nobody matches that' : 'Nobody here yet'}</p>
        </div>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-background">
          {shown.map((g) => {
            const s = g.response.submission;
            const busy = (checkIn.isPending && checkIn.variables === s.nullifier) || (undo.isPending && undo.variables === s.nullifier);
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium" aria-hidden>
                  {(g.name || '#').charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{g.name || <span className="text-muted-foreground">No name given</span>}</span>
                  {g.email && <span className="block truncate text-xs text-muted-foreground">{g.email}</span>}
                  <span className="block text-xs whitespace-nowrap text-muted-foreground">
                    Entry <span className="font-mono">{g.entry}</span>
                  </span>
                  <Badges guest={g} className="mt-1.5 sm:hidden" />
                </span>
                <Badges guest={g} className="hidden sm:flex" />
                {tickets && g.holds && (
                  <span className="shrink-0">
                    {s.checkedInAt ? (
                      <Button variant="ghost" size="sm" onClick={() => undo.mutate(s.nullifier)} disabled={busy} title="Undo this check-in">
                        {busy ? <Spinner /> : <Undo2Icon />} Undo
                      </Button>
                    ) : (
                      <Button variant="outline" size="sm" onClick={() => checkIn.mutate(s.nullifier)} disabled={busy} title="For someone without their ticket (a dead phone)">
                        {busy ? <Spinner /> : <CheckIcon />} Check in
                      </Button>
                    )}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Badges({ guest: g, className }: { guest: Guest; className?: string }) {
  return (
    <span className={cn('flex flex-wrap items-center gap-1.5', className)}>
      <StateBadge guest={g} />
      {g.response.submission.claimed && <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Claimed</span>}
    </span>
  );
}

function StateBadge({ guest: g }: { guest: Guest }) {
  const s = g.response.submission;
  const [label, tone] =
    g.state === 'in'
      ? [`In at ${clock(s.checkedInAt!)}${s.guestsIn ? ` +${s.guestsIn}` : ''}`, 'bg-seal/10 text-seal']
      : g.state === 'won'
        ? ['Won', 'bg-seal/10 text-seal']
        : g.state === 'lost'
          ? ['Not drawn', 'bg-muted text-muted-foreground']
          : g.state === 'waiting'
            ? ['In the draw', 'bg-midnight-soft text-midnight']
            : ['Has a spot', 'bg-muted text-foreground'];
  return <span className={cn('rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap', tone)}>{label}</span>;
}

function guestsCsv(guests: Guest[], o: { draw: boolean; tickets: boolean }) {
  const header = ['Entry', 'Name', 'Email', ...(o.draw ? ['Won', 'Claimed'] : []), ...(o.tickets ? ['Checked in at', 'Guests'] : []), 'Receipt'];
  const rows = guests.map((g) => {
    const s = g.response.submission;
    return [
      g.entry,
      g.name,
      g.email,
      ...(o.draw ? [s.won === null ? '' : s.won ? 'yes' : 'no', s.claimed ? 'yes' : 'no'] : []),
      ...(o.tickets ? [s.checkedInAt ?? '', String(s.guestsIn)] : []),
      s.id,
    ];
  });
  return toCsvRows([header, ...rows]);
}
