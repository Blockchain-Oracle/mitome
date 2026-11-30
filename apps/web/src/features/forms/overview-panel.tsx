// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// A form's Overview, after Luma's event Overview: what to do next, the page people see
// with its link, what still blocks publishing, and where the form lives on Midnight.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangleIcon,
  ArrowUpRightIcon,
  CheckCircle2Icon,
  CheckIcon,
  CopyIcon,
  ListChecksIcon,
  MapPinIcon,
  RocketIcon,
  ScanLineIcon,
  Share2Icon,
  UsersIcon,
} from 'lucide-react';
import { checksOf, type FormDocument } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { cn } from '@mitome/ui/lib/utils';
import type { FormDetail } from '@/lib/api';
import { networkOf } from '@/lib/networks';
import { midnightStatus } from '@/features/forms/queries';

type Tab = 'content' | 'share' | 'results' | 'settings';

const short = (hex: string) => `${hex.slice(0, 8)}…${hex.slice(-6)}`;

function when(startsAt: number, endsAt: number | undefined, timeZone: string | undefined) {
  const opts: Intl.DateTimeFormatOptions = { timeZone, weekday: 'long', day: 'numeric', month: 'long' };
  const time: Intl.DateTimeFormatOptions = { timeZone, hour: '2-digit', minute: '2-digit' };
  const start = new Date(startsAt * 1000);
  return {
    month: start.toLocaleString(undefined, { timeZone, month: 'short' }).toUpperCase(),
    day: start.toLocaleString(undefined, { timeZone, day: 'numeric' }),
    date: start.toLocaleString(undefined, opts),
    time: `${start.toLocaleString(undefined, time)}${endsAt ? ` – ${new Date(endsAt * 1000).toLocaleString(undefined, time)}` : ''}${timeZone ? ` · ${timeZone.split('/').pop()?.replaceAll('_', ' ')}` : ''}`,
  };
}

export function OverviewPanel({
  form,
  doc,
  problems,
  unpublished,
  onTab,
  onPublish,
}: {
  form: FormDetail;
  doc: FormDocument;
  problems: { id: string; message: string }[];
  unpublished: boolean;
  onTab: (tab: Tab) => void;
  onPublish: () => void;
}) {
  const live = !!form.contractAddress;
  const archived = !!form.archivedAt;
  const open = live && form.status === 'live' && !archived;
  const stateLabel = archived
    ? 'Archived'
    : form.status === 'paused'
      ? 'Paused'
      : form.status === 'closed'
        ? 'Closed'
        : form.status === 'publishing'
          ? 'Publishing…'
          : live
            ? unpublished
              ? 'Live · changes not published'
              : 'Live'
            : 'Draft';
  const link = `${window.location.origin}/f/${form.slug}`;
  const event = doc.settings.event;
  const checks = checksOf(doc).length;
  const questions = doc.blocks.length - checks;
  // A draft isn't on a network yet: name the one this server publishes to first.
  const defaultNetwork = useQuery(midnightStatus).data?.midnight.networks[0]?.network;
  const net = networkOf(form.network ?? defaultNetwork);
  const explorer = form.contractAddress && net.explorer ? net.explorer(form.contractAddress) : null;
  const cover = doc.theme.coverImageUrl;
  const ev = event ? when(event.startsAt, event.endsAt, event.timeZone) : null;
  const [copied, setCopied] = useState(false);
  const copy = () => void navigator.clipboard.writeText(link).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)));
  const blockers = [...problems, ...(doc.blocks.length === 0 ? [{ id: 'empty', message: 'Add at least one question' }] : [])];

  const actions = [
    { label: 'Questions', detail: `${questions} ${questions === 1 ? 'question' : 'questions'} · ${checks} ${checks === 1 ? 'check' : 'checks'}`, icon: ListChecksIcon, tone: 'text-midnight bg-midnight-soft', onClick: () => onTab('content') },
    live
      ? { label: 'Share', detail: 'Link, QR code and embed', icon: Share2Icon, tone: 'text-seal bg-seal-soft', onClick: () => onTab('share') }
      : { label: 'Publish', detail: `Put it on Midnight ${net.short}`, icon: RocketIcon, tone: 'text-seal bg-seal-soft', onClick: onPublish },
    form.tickets
      ? { label: 'Check in', detail: 'Scan tickets at the door', icon: ScanLineIcon, tone: 'text-success bg-success/10', href: `/check-in/${form.id}` }
      : { label: 'Responses', detail: `${form.responses} ${form.responses === 1 ? 'entry' : 'entries'}`, icon: UsersIcon, tone: 'text-success bg-success/10', onClick: () => onTab('results') },
  ];

  return (
    <div className="mx-auto w-full max-w-[1040px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="grid gap-3 sm:grid-cols-3">
        {actions.map((a) => {
          const inner = (
            <>
              <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-lg', a.tone)}>
                <a.icon className="size-[18px]" />
              </span>
              <span className="min-w-0 text-left">
                <span className="block text-[15px] font-medium">{a.label}</span>
                <span className="block truncate text-xs text-muted-foreground">{a.detail}</span>
              </span>
            </>
          );
          const cls = 'flex items-center gap-3 rounded-xl border bg-card px-4 py-3.5 shadow-float transition-colors hover:border-border-strong';
          return 'href' in a && a.href ? (
            <a key={a.label} href={a.href} className={cls}>
              {inner}
            </a>
          ) : (
            <button key={a.label} type="button" onClick={a.onClick} className={cls}>
              {inner}
            </button>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {/* The page people see, in small */}
        <section aria-label="The form page" className="self-start overflow-hidden rounded-2xl border bg-card shadow-float">
          <div className="flex gap-4 p-4">
            <div className="size-28 shrink-0 overflow-hidden rounded-xl bg-muted sm:size-32">
              {cover ? <img src={cover} alt="" className="size-full object-cover" /> : <div className="flex size-full items-center justify-center"><MitomeMark className="size-10 opacity-40 grayscale" /></div>}
            </div>
            <div className="min-w-0 space-y-2">
              <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium', open ? 'bg-success/10 text-success' : 'bg-muted text-muted-foreground')}>
                <span className={cn('size-1.5 rounded-full', open ? 'bg-success' : 'bg-subtle-foreground')} />
                {stateLabel}
              </span>
              <h2 className="line-clamp-2 text-xl leading-tight font-semibold tracking-[-0.01em]">{doc.title}</h2>
              {ev && (
                <p className="text-sm text-muted-foreground">
                  {ev.date} · {ev.time.split(' · ')[0]}
                </p>
              )}
              {event?.place && <p className="truncate text-sm text-muted-foreground">{event.place}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2 border-t bg-muted/40 px-4 py-2.5">
            <span className={cn('min-w-0 flex-1 truncate font-mono text-[13px]', !live && 'text-subtle-foreground')}>{link.replace(/^https?:\/\//, '')}</span>
            {live && !archived ? (
              <>
                <Button size="xs" variant="ghost" onClick={copy}>
                  {copied ? <CheckIcon /> : <CopyIcon />}
                  {copied ? 'Copied' : 'Copy'}
                </Button>
                <Button size="xs" variant="ghost" asChild>
                  <a href={link} target="_blank" rel="noreferrer">
                    Open <ArrowUpRightIcon />
                  </a>
                </Button>
              </>
            ) : (
              <span className="text-xs text-subtle-foreground">{archived ? 'Offline while archived' : 'Works once published'}</span>
            )}
          </div>
        </section>

        <div className="space-y-4">
          {ev && (
            <section aria-labelledby="when-h" className="space-y-3">
              <h3 id="when-h" className="text-sm font-medium">When &amp; where</h3>
              <div className="flex items-start gap-3">
                <span className="flex w-11 shrink-0 flex-col items-center overflow-hidden rounded-lg border text-center">
                  <span className="w-full bg-muted py-0.5 text-[10px] font-semibold text-muted-foreground">{ev.month}</span>
                  <span className="py-0.5 text-base font-semibold">{ev.day}</span>
                </span>
                <span className="text-sm">
                  <span className="block font-medium">{ev.date}</span>
                  <span className="block text-muted-foreground">{ev.time}</span>
                </span>
              </div>
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-lg border">
                  {event?.place ? <MapPinIcon className="size-4 text-muted-foreground" /> : <AlertTriangleIcon className="size-4 text-warning" />}
                </span>
                {event?.place ? (
                  <span className="pt-2.5 text-sm font-medium">{event.place}</span>
                ) : (
                  <button type="button" onClick={() => onTab('settings')} className="text-left text-sm">
                    <span className="block font-medium text-warning">Place missing</span>
                    <span className="block text-muted-foreground">Add a venue or “Online” before you publish.</span>
                  </button>
                )}
              </div>
            </section>
          )}

          {!live && (
            <section aria-labelledby="ready-h" className="rounded-xl border bg-card p-4">
              <h3 id="ready-h" className="mb-2 flex items-center gap-2 text-sm font-medium">
                {blockers.length ? <AlertTriangleIcon className="size-4 text-warning" /> : <CheckCircle2Icon className="size-4 text-success" />}
                {blockers.length ? 'Before you publish' : 'Ready to publish'}
              </h3>
              {blockers.length > 0 ? (
                <ul className="space-y-1.5 text-sm text-muted-foreground">
                  {blockers.slice(0, 4).map((b) => (
                    <li key={b.id} className="flex gap-2">
                      <span aria-hidden className="mt-2 size-1 shrink-0 rounded-full bg-warning" />
                      {b.message}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">Everything checks out. Publishing gives this form its own contract.</p>
              )}
            </section>
          )}

          <section aria-labelledby="midnight-h" className="rounded-xl border border-midnight/25 bg-midnight-soft/50 p-4">
            <h3 id="midnight-h" className="flex items-center gap-2 text-sm font-medium">
              <MidnightMark className="size-4 text-midnight" title="" aria-hidden />
              {live ? `On Midnight ${net.short}` : form.status === 'publishing' ? 'Going live on Midnight…' : 'Not on Midnight yet'}
            </h3>
            {live ? (
              <>
                <p className="mt-1.5 text-sm text-muted-foreground">Each entry is a zero-knowledge proof this contract checks. Nobody can add, change or drop one unseen, not even you.</p>
                <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
                  <dt className="text-muted-foreground">Contract</dt>
                  <dd className="truncate font-mono text-[13px]">{short(form.contractAddress!)}</dd>
                  <dt className="text-muted-foreground">Entries recorded</dt>
                  <dd className="font-medium tabular-nums">{form.responses}</dd>
                </dl>
                {explorer && (
                  <Button size="sm" variant="outline" asChild className="mt-3">
                    <a href={explorer} target="_blank" rel="noreferrer">
                      View on the explorer <ArrowUpRightIcon />
                    </a>
                  </Button>
                )}
              </>
            ) : (
              <>
                <p className="mt-1.5 text-sm text-muted-foreground">Publishing deploys this form’s own contract. From then on, every entry is a proof made on the person’s device and checked on Midnight.</p>
                {form.status !== 'publishing' && (
                  <Button size="sm" className="mt-3" onClick={onPublish} disabled={blockers.length > 0}>
                    <RocketIcon /> Publish
                  </Button>
                )}
              </>
            )}
          </section>

        </div>
      </div>
    </div>
  );
}
