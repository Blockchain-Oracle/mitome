// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// /f/:slug/entries: a form's entries and its fair draw, for anyone. The count
// is read straight from Midnight; once drawn, the winners can be checked in
// this browser ("Check it yourself"), and a person who entered from this
// browser sees whether they won without asking anyone.
import { useEffect, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeftIcon, CalendarDaysIcon, CheckIcon, CircleDashedIcon, ExternalLinkIcon, XIcon } from 'lucide-react';
import { entryLabel } from '@mitome/contract/draw';
import { PublicAnnouncements } from '@/features/inbox/public-announcements';
import { Seal } from '@mitome/ui/components/seal';
import { Button } from '@mitome/ui/components/button';
import { Spinner } from '@mitome/ui/components/spinner';
import { cn } from '@mitome/ui/lib/utils';
import { networkOf } from '@/lib/networks';
import { readChain } from '@/features/results/read-chain';
import { answerForForm, type SentAnswer } from '@/features/respond/local-store';
import type { PublicForm, PublicDraw } from '@/features/respond/types';
import { checkDraw, type CheckState, type DrawCheck } from './check-draw';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { AddToCalendar } from '@/features/tickets/add-to-calendar';
import { ShareButton } from '@/features/tickets/share-button';
import { eventWhen } from '@/features/tickets/event';

const when = (unix: number) => new Date(unix * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function EntriesPage({ form }: { form: PublicForm }) {
  const net = networkOf(form.network);
  const draw = form.draw ?? null;
  const chain = useQuery({
    queryKey: ['entries-chain', form.contractAddress],
    queryFn: () => readChain(form.network, form.contractAddress),
    refetchInterval: draw?.state === 'open' ? 20_000 : false,
    staleTime: 10_000,
  });
  const [mine, setMine] = useState<SentAnswer | null>(null);
  useEffect(() => {
    void answerForForm(form.id).then((a) => setMine(a ?? null));
  }, [form.id]);

  const entries = chain.data ? chain.data.receipts.length : draw?.result?.entries ?? form.spots?.taken ?? null;
  const winners = draw?.result?.winners ?? [];
  // Whether this browser's entry is really on Midnight (an entry still recording, or one whose proof went stale
  // and wasn't sent again before closing, isn't in the draw).
  const onChain = mine && chain.data ? chain.data.receipts.some((r) => r.nullifier === mine.nullifier) : null;
  const myStatus: MyStatus = !mine
    ? 'none'
    : onChain === false
      ? !draw || draw.state === 'open'
        ? 'recording'
        : 'missed'
      : !draw?.result
        ? 'in'
        : winners.includes(mine.nullifier)
          ? 'won'
          : 'lost';

  return (
    <main className="min-h-svh bg-canvas">
      <div className="mx-auto flex max-w-2xl flex-col gap-10 px-4 py-10 sm:py-16">
        <Link to="/f/$slug" params={{ slug: form.slug }} className="inline-flex w-fit items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeftIcon className="size-4" /> {form.document.title}
        </Link>

        <header className="space-y-4">
          <p className="eyebrow flex flex-wrap items-center gap-2">
            <MidnightMark className="size-3.5 text-midnight" title="" aria-hidden /> Entries on {net.label}
            {net.explorer && (
              <a href={net.explorer(form.contractAddress)} target="_blank" rel="noreferrer" className="normal-case tracking-normal text-muted-foreground underline-offset-4 hover:text-midnight hover:underline">
                · see the contract
              </a>
            )}
          </p>
          <Seal className="size-14" />
          <div className="space-y-2">
            <h1 className="text-4xl leading-[1.05] font-title tracking-tight text-balance sm:text-5xl">
              {entries === null ? 'Entries' : `${entries.toLocaleString()} ${entries === 1 ? 'person' : 'people'} entered`}
            </h1>
            <p className="text-lg text-muted-foreground text-pretty">{headline(draw, form)}</p>
          </div>
          {form.document.settings.event && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
              <span className="flex items-center gap-1.5">
                <CalendarDaysIcon className="size-4 text-muted-foreground" />
                {eventWhen(form.document.settings.event)}
              </span>
              <AddToCalendar
                size="sm"
                entry={{ title: form.document.title, event: form.document.settings.event, url: `${window.location.origin}/f/${form.slug}`, note: 'Details and entries:' }}
              />
            </div>
          )}
          <ShareButton size="sm" url={`${window.location.origin}/f/${form.slug}/entries`} title={`Entries: ${form.document.title}`} text="Every entry, recorded on Midnight." label="Share entries" />
        </header>

        {myStatus !== 'none' && <YourEntry status={myStatus} label={entryLabel(BigInt(mine!.nullifier))} receiptId={mine!.receiptId} />}

        <PublicAnnouncements slug={form.slug} network={form.network} contractAddress={form.contractAddress} organiser={form.owner?.domain} />

        {draw && <DrawTimeline draw={draw} />}

        {draw?.result && (
          <section className="space-y-4">
            <h2 className="text-xl font-title tracking-tight">Winners</h2>
            <ol className="grid gap-2 sm:grid-cols-2">
              {winners.map((w, i) => (
                <li
                  key={w}
                  className={cn('flex items-center gap-3 rounded-xl border bg-background px-4 py-3', mine?.nullifier === w && 'border-seal/40 bg-seal-soft')}
                >
                  <span className="w-8 text-sm text-subtle-foreground tabular-nums">{i + 1}</span>
                  <span className="font-mono text-sm">{entryLabel(BigInt(w))}</span>
                  {mine?.nullifier === w && <span className="ml-auto text-xs font-medium text-seal">You</span>}
                </li>
              ))}
            </ol>
            {winners.length === 0 && <p className="text-muted-foreground">Nobody entered, so there are no winners.</p>}
          </section>
        )}

        {draw?.result && <CheckYourself form={form} draw={draw} />}

        <footer className="space-y-1 border-t pt-6 text-sm text-muted-foreground">
          <p>
            Recorded on {net.label}.{' '}
            {provesPerson(form)
              ? 'Each entry is one real person, proven in their own browser; nobody, Mitome included, keeps anyone’s ID.'
              : form.checks.length
                ? 'One entry per verified passport, email, account or wallet, proven in the person’s own browser; nobody, Mitome included, keeps what they proved.'
                : 'One entry per browser, each with its own receipt; nobody, Mitome included, can remove or change one without it showing here.'}
          </p>
          {net.explorer && (
            <a href={net.explorer(form.contractAddress)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 underline underline-offset-4 hover:text-foreground">
              See the form’s contract on a Midnight explorer <ExternalLinkIcon className="size-3.5" />
            </a>
          )}
          {chain.isError && <p className="text-warning">Couldn’t reach Midnight’s indexer just now; the count shown is Mitome’s.</p>}
        </footer>
      </div>
    </main>
  );
}

/** Whether the form proves each entry is a different person (a person or identity check). */
const provesPerson = (form: PublicForm) => form.checks.includes('person') || form.checks.includes('identity');
/** One entry per what: a person, a verified passport, email, account or wallet (any check), or a browser (no checks). */
const onePer = (form: PublicForm) => (provesPerson(form) ? 'person' : form.checks.length ? 'verified identity' : 'browser');

function headline(draw: PublicDraw | null, form: PublicForm): string {
  if (!draw) {
    if (form.spots) return `${Math.max(0, form.spots.limit - form.spots.taken).toLocaleString()} of ${form.spots.limit.toLocaleString()} spots left. First come, first served.`;
    return `Every entry is recorded on Midnight, one per ${onePer(form)}.`;
  }
  const n = draw.winnerCount.toLocaleString();
  if (draw.state === 'open') return `Entries close ${when(draw.closesAt)}. Then ${n} ${draw.winnerCount === 1 ? 'winner is' : 'winners are'} drawn by Midnight’s next block.`;
  if (draw.state === 'waiting') return 'Entries are closed. Waiting for the next Midnight block, the dice roll nobody knows in advance.';
  return `${n} ${draw.winnerCount === 1 ? 'winner' : 'winners'} drawn by Midnight block #${draw.result!.blockHeight.toLocaleString()}.`;
}

type MyStatus = 'none' | 'recording' | 'missed' | 'in' | 'won' | 'lost';

function YourEntry({ status, label, receiptId }: { status: Exclude<MyStatus, 'none'>; label: string; receiptId: string }) {
  const copy = {
    recording: { title: 'Your entry is being recorded', text: 'It counts once Midnight records it, usually within a minute. Your receipt shows its progress.' },
    missed: { title: 'Your entry didn’t make it', text: 'It wasn’t recorded on Midnight before entries closed, so it isn’t in the draw.' },
    in: { title: 'You’re in', text: 'Your entry is recorded. Come back after the draw, or keep your receipt.' },
    won: { title: 'You won', text: 'Open your receipt to claim your spot.' },
    lost: { title: 'Not this time', text: 'Your entry was in the draw, and the dice picked others. Thanks for entering.' },
  }[status];
  return (
    <section className={cn('flex items-center gap-4 rounded-2xl p-5 ring-1', status === 'won' ? 'bg-seal-soft ring-seal/30' : 'bg-background ring-border')}>
      {status === 'won' ? <Seal className="size-12" /> : <Seal variant="solid" className="size-10 text-foreground/80" />}
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {copy.title} <span className="ml-1 font-mono text-sm text-muted-foreground">{label}</span>
        </p>
        <p className="text-sm text-muted-foreground">{copy.text}</p>
      </div>
      <Button asChild variant={status === 'won' ? 'default' : 'outline'} size="sm">
        <Link to="/r/$id" params={{ id: receiptId }}>
          {status === 'won' ? 'Claim' : 'Receipt'}
        </Link>
      </Button>
    </section>
  );
}

function DrawTimeline({ draw }: { draw: PublicDraw }) {
  const steps: { label: string; detail: string; done: boolean; active: boolean }[] = [
    { label: 'Entries open', detail: `Until ${when(draw.closesAt)}`, done: draw.state !== 'open', active: draw.state === 'open' },
    {
      label: 'The dice roll',
      detail: draw.result ? `Midnight block #${draw.result.blockHeight.toLocaleString()}, ${new Date(draw.result.blockTime).toLocaleTimeString()}` : `The first block after ${when(draw.drawAt)}`,
      done: !!draw.result,
      active: draw.state === 'waiting',
    },
    {
      label: 'Sealed on Midnight',
      detail: draw.state === 'sealed' ? 'The result can’t be redone' : draw.result ? 'Waiting for the organiser to seal it' : 'After the draw',
      done: draw.state === 'sealed',
      active: draw.state === 'drawn',
    },
  ];
  return (
    <ol className="grid gap-3 sm:grid-cols-3">
      {steps.map((s) => (
        <li key={s.label} className={cn('space-y-1 rounded-xl bg-background p-4 ring-1 ring-border', s.active && 'ring-foreground/20')}>
          <span className={cn('flex size-6 items-center justify-center rounded-full', s.done ? 'bg-seal text-seal-foreground' : 'bg-muted text-muted-foreground')}>
            {s.done ? <CheckIcon className="size-3.5" /> : s.active ? <Spinner className="size-3.5" /> : <CircleDashedIcon className="size-3.5" />}
          </span>
          <p className="pt-1 text-sm font-medium">{s.label}</p>
          <p className="text-xs text-muted-foreground">{s.detail}</p>
        </li>
      ))}
    </ol>
  );
}

function CheckYourself({ form, draw }: { form: PublicForm; draw: PublicDraw }) {
  const check = useQuery<DrawCheck>({
    queryKey: ['draw-check', form.contractAddress, draw.result?.fingerprint],
    queryFn: () => checkDraw(form, draw),
    enabled: false,
  });
  const rows: { key: keyof Omit<DrawCheck, 'found'>; label: string; detail: (c: DrawCheck) => ReactNode }[] = [
    {
      key: 'block',
      label: 'The dice roll is the first block a minute after closing',
      detail: (c) =>
        c.found.blockTime ? `Block #${draw.result!.blockHeight} at ${new Date(c.found.blockTime).toLocaleTimeString()}; the one before it came earlier.` : 'Block not found.',
    },
    { key: 'entries', label: 'The entries are the receipts in the form’s contract', detail: (c) => `${c.found.entries} on Midnight, ${draw.result!.entries} in the draw.` },
    { key: 'winners', label: 'Rerunning the draw here gives the same winners', detail: () => 'Each entry’s ticket is SHA-256 of the dice roll and the entry; the lowest win.' },
    {
      key: 'sealed',
      label: 'The fingerprint sealed on Midnight matches',
      detail: (c) => (c.sealed === 'pending' ? 'Not sealed yet.' : `Contract's recorded value ${c.found.onChainFingerprint?.slice(0, 12)}…`),
    },
  ];
  return (
    <section className="space-y-4 rounded-2xl bg-muted/60 p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-title tracking-tight">Check it yourself</h2>
          <p className="text-sm text-muted-foreground">Reruns the draw in this browser from Midnight’s public data. No account, nothing to trust.</p>
        </div>
        <Button variant="outline" onClick={() => void check.refetch()} disabled={check.isFetching}>
          {check.isFetching ? <Spinner /> : null} {check.data ? 'Check again' : 'Run the check'}
        </Button>
      </div>
      {(check.data || check.isFetching) && (
        <ul className="space-y-3">
          {rows.map((r) => {
            const state: CheckState | 'running' = check.data ? check.data[r.key] : 'running';
            return (
              <li key={r.key} className="flex gap-3">
                <span
                  className={cn(
                    'mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full',
                    state === 'pass' ? 'bg-seal text-seal-foreground' : state === 'fail' ? 'bg-destructive text-white' : 'bg-background text-muted-foreground ring-1 ring-border',
                  )}
                >
                  {state === 'pass' ? <CheckIcon className="size-3" /> : state === 'fail' ? <XIcon className="size-3" /> : state === 'running' ? <Spinner className="size-3" /> : <CircleDashedIcon className="size-3" />}
                </span>
                <div className="min-w-0 space-y-0.5">
                  <p className="text-sm font-medium">{r.label}</p>
                  {check.data && <p className="text-xs text-muted-foreground">{r.detail(check.data)}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {check.isError && <p className="text-sm text-destructive">{(check.error as Error).message}</p>}
    </section>
  );
}
