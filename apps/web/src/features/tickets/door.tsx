// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The door (Luma's check-in, Refero 9fed0a79 / 8fe24d88): the phone's camera
// reads a ticket, the phone checks it against the form's entries on Midnight
// (read once when the page opens), and Mitome records it as used, once.
// Teammates open it from the form; volunteers from a door link.
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangleIcon, CameraOffIcon, CheckIcon, FlashlightIcon, FlashlightOffIcon, KeyboardIcon, RotateCcwIcon, ScanLineIcon, SearchIcon, Undo2Icon, XIcon } from 'lucide-react';
import { entryLabel, fieldFromBytes } from '@mitome/contract/draw';
import { decodeTicketCode, fromHex, verifyTicket } from '@mitome/crypto';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { Seal } from '@mitome/ui/components/seal';
import { Spinner } from '@mitome/ui/components/spinner';
import { cn } from '@mitome/ui/lib/utils';
import { api, ApiError, publicApi } from '@/lib/api';
import { networkOf } from '@/lib/networks';
import { readChain } from '@/features/results/read-chain';
import type { PublicDraw } from '@/features/respond/types';
import { eventWhen } from './event';
import { feedback, useQrCamera } from './scanner';

export interface DoorState {
  form: {
    id: string;
    title: string;
    slug: string;
    network: string;
    contractAddress: string;
    event: { startsAt: number; endsAt?: number; place?: string; timeZone?: string } | null;
    draw: boolean;
    /** Guests each ticket may bring besides its holder. */
    guests: number;
  };
  holders: number;
  /** For a draw form: whether it has been drawn. */
  drawn: boolean | null;
  /** Every ticket by entry number, for looking one up. */
  tickets: { nullifier: string; entry: string }[];
  checkIns: { nullifier: string; entry: string; checkedInAt: string; guests: number; manual: boolean }[];
}

type CheckIn = { result: 'admitted' | 'already'; entry: string; nullifier: string; checkedInAt: string; guests: number; guestsAllowed: number };

/** Who is at the door: a signed-in teammate, or a volunteer's door link. */
export type DoorAccess = { kind: 'team'; formId: string } | { kind: 'link'; token: string };

const base = (a: DoorAccess) => (a.kind === 'team' ? `/api/forms/${a.formId}` : `/api/public/door/${a.token}`);
const call = <T,>(a: DoorAccess, path: string, init?: { method?: string; body?: unknown }) => (a.kind === 'team' ? api<T>(path, init) : publicApi<T>(path, init));

export const doorQuery = (a: DoorAccess) => ({
  queryKey: ['door', a.kind === 'team' ? a.formId : a.token],
  queryFn: () => call<DoorState & { label?: string }>(a, a.kind === 'team' ? `${base(a)}/door` : base(a)),
  refetchInterval: 15_000,
  // A wrong, turned-off or unticketed link won't fix itself by asking again.
  retry: (n: number, err: Error) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && n < 3,
});

type Passed = { entry: string; nullifier: string; at: string; source: Source; guests: number; guestsAllowed: number };
type Outcome = ({ kind: 'admitted' } & Passed) | ({ kind: 'already' } & Passed) | { kind: 'rejected'; title: string; detail: string };
/** Where the ticket was checked: in this phone against Midnight, or by Mitome's server (an entry newer than the page). */
type Source = 'midnight' | 'mitome';

/** The guest list as Midnight has it: every entry's answer key, and the sealed winners on a draw form. */
function useChainList(state: DoorState | undefined) {
  return useQuery({
    queryKey: ['door-chain', state?.form.contractAddress],
    enabled: !!state,
    staleTime: 60_000,
    queryFn: async () => {
      const f = state!.form;
      const draw = f.draw ? (await publicApi<{ draw: PublicDraw }>(`/api/public/forms/${f.slug}/draw`)).draw : null;
      const check = draw?.result ? { blockHash: draw.result.blockHash, winnerCount: draw.winnerCount, winners: draw.result.winners } : undefined;
      const chain = await readChain(f.network, f.contractAddress, check);
      return {
        keys: new Map(chain.receipts.map((r) => [r.nullifier, r.answerKey])),
        winners: draw?.result ? new Set(draw.result.winners) : null,
        /** The winners match the fingerprint the owner sealed on Midnight. */
        winnersSealed: !!check && chain.drawn !== null && chain.drawn !== '0' && chain.drawn === chain.drawFingerprint,
      };
    },
  });
}

const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

export function Door({ access, back }: { access: DoorAccess; back?: ReactNode }) {
  const queryClient = useQueryClient();
  const door = useQuery(doorQuery(access));
  const chain = useChainList(door.data);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [view, setView] = useState<'scan' | 'list'>('scan');
  const busy = useRef(false);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: doorQuery(access).queryKey });

  const record = useMutation({
    mutationFn: (code: string) => call<CheckIn>(access, `${base(access)}/check-ins`, { body: { code } }),
  });
  // Plus-ones: how many came in with the ticket's holder.
  const guests = useMutation({
    mutationFn: ({ nullifier, n }: { nullifier: string; n: number }) =>
      call<{ guests: number }>(access, `${base(access)}/check-ins/${nullifier}`, { method: 'PATCH', body: { guests: n } }),
    onSuccess: (r) => {
      setOutcome((o) => (o && o.kind !== 'rejected' ? { ...o, guests: r.guests } : o));
      refresh();
    },
  });
  const undo = useMutation({
    mutationFn: (nullifier: string) => call<void>(access, `${base(access)}/check-ins/${nullifier}`, { method: 'DELETE' }),
    onSuccess: () => {
      setOutcome(null);
      refresh();
    },
  });

  const show = useCallback((o: Outcome) => {
    setOutcome(o);
    feedback(o.kind === 'admitted' ? 'ok' : o.kind === 'already' ? 'warn' : 'error');
  }, []);

  const onCode = useCallback(
    async (text: string) => {
      if (busy.current || !door.data) return;
      const code = decodeTicketCode(text.includes('#') ? text.slice(text.indexOf('#') + 1) : text);
      if (!code) return show({ kind: 'rejected', title: 'Not a Mitome ticket', detail: 'This QR code isn’t a ticket. Ask for the ticket on their receipt.' });
      busy.current = true;
      try {
        const nullifier = fieldFromBytes(code.nullifier).toString();
        let source: Source = 'mitome';
        const list = chain.data;
        const key = list?.keys.get(nullifier);
        if (list && key) {
          // Checked here first, against the entry's key on Midnight.
          const v = verifyTicket({ formAddress: fromHex(door.data.form.contractAddress), answerPublicKey: fromHex(key), code });
          if (v === 'bad-signature') return show({ kind: 'rejected', title: 'Not a real ticket', detail: 'This code wasn’t made by the ticket’s holder.' });
          if (v === 'expired') return show({ kind: 'rejected', title: 'Old code', detail: 'This is an old picture of the ticket. Ask them to open their ticket again; the code renews every 20 seconds.' });
          if (list.winners && !list.winners.has(nullifier)) return show({ kind: 'rejected', title: 'Not drawn', detail: `Entry ${entryLabel(BigInt(nullifier))} was in the draw but didn’t win a spot.` });
          source = 'midnight';
        }
        const r = await record.mutateAsync(text);
        show({ kind: r.result, entry: r.entry, nullifier, at: r.checkedInAt, source, guests: r.guests, guestsAllowed: r.guestsAllowed });
        refresh();
        if (!key) void chain.refetch(); // An entry newer than our copy of the list: read Midnight again.
      } catch (err) {
        const msg = err instanceof ApiError ? err.message : 'Couldn’t check this ticket. Try again.';
        const title = err instanceof ApiError && err.status === 404 ? 'Not for this event' : err instanceof ApiError && err.status === 0 ? 'No connection' : 'Not let in';
        show({ kind: 'rejected', title, detail: msg });
      } finally {
        busy.current = false;
      }
    },
    [door.data, chain, record, show], // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (door.isPending) return <DoorShell back={back}><Centered><Spinner className="size-5" /></Centered></DoorShell>;
  if (door.isError)
    return (
      <DoorShell back={back}>
        <Centered>
          <AlertTriangleIcon className="size-6 text-warning" />
          <p className="max-w-xs text-sm">{door.error.message}</p>
        </Centered>
      </DoorShell>
    );

  const d = door.data;
  const inCount = d.checkIns.length;
  const guestsIn = d.checkIns.reduce((n, c) => n + c.guests, 0);
  const net = networkOf(d.form.network);

  return (
    <DoorShell back={back}>
      <header className="space-y-3 border-b bg-background px-4 py-4 sm:px-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">{d.label ? `Door · ${d.label}` : 'Check-in'}</p>
            <h1 className="truncate text-lg font-title tracking-tight">{d.form.title}</h1>
            {d.form.event && <p className="text-[13px] text-muted-foreground">{eventWhen(d.form.event)}</p>}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-2xl font-title tabular-nums">
              {inCount}
              <span className="text-base text-muted-foreground"> / {d.holders}</span>
            </p>
            <p className="text-xs text-muted-foreground">{guestsIn ? `in, +${guestsIn} ${guestsIn === 1 ? 'guest' : 'guests'}` : 'in'}</p>
          </div>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-seal transition-[width]" style={{ width: `${d.holders ? Math.min(100, (inCount / d.holders) * 100) : 0}%` }} />
        </div>
        <ChainLine chain={chain} netLabel={net.short} drawPending={d.form.draw && d.drawn === false} />
        <div role="tablist" className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 lg:hidden">
          {(['scan', 'list'] as const).map((v) => (
            <button
              key={v}
              role="tab"
              aria-selected={view === v}
              onClick={() => setView(v)}
              className={cn('rounded-md py-1.5 text-sm font-medium text-muted-foreground transition-colors', view === v && 'bg-background text-foreground shadow-xs')}
            >
              {v === 'scan' ? 'Scan' : `Tickets (${inCount}/${d.holders})`}
            </button>
          ))}
        </div>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className={cn('relative min-h-0 flex-col', view === 'scan' ? 'flex' : 'hidden lg:flex')}>
          <Scanner onCode={(t) => void onCode(t)} paused={!!outcome || view !== 'scan'} />
          {outcome && (
            <OutcomeSheet
              outcome={outcome}
              netLabel={net.short}
              onNext={() => setOutcome(null)}
              onUndo={(n) => undo.mutate(n)}
              undoing={undo.isPending}
              onGuests={(nullifier, n) => guests.mutate({ nullifier, n })}
              savingGuests={guests.isPending ? (guests.variables?.n ?? null) : null}
            />
          )}
        </div>
        <aside className={cn('min-h-0 overflow-y-auto border-l bg-background', view === 'list' ? 'block' : 'hidden lg:block')}>
          <TicketList state={d} onUndo={(n) => undo.mutate(n)} undoing={undo.isPending ? undo.variables : undefined} />
        </aside>
      </div>
    </DoorShell>
  );
}

function DoorShell({ back, children }: { back?: ReactNode; children: ReactNode }) {
  return (
    <main className="flex h-svh flex-col bg-canvas">
      {back}
      {children}
    </main>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">{children}</div>;
}

function ChainLine({ chain, netLabel, drawPending }: { chain: ReturnType<typeof useChainList>; netLabel: string; drawPending: boolean }) {
  if (drawPending) return <p className="text-[13px] text-warning">Not drawn yet: tickets appear once Midnight picks the winners.</p>;
  return (
    <p className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
      <MidnightMark className="size-3.5 shrink-0 text-midnight" title="" aria-hidden />
      {chain.isPending
        ? 'Reading the entries from Midnight…'
        : chain.isError
          ? 'Couldn’t read Midnight; Mitome checks each ticket instead.'
          : `${chain.data.keys.size} entries read from ${netLabel}${chain.data.winners ? (chain.data.winnersSealed ? ' · winners sealed on Midnight' : ' · winners not sealed yet') : ''}. Tickets are checked on this phone.`}
    </p>
  );
}

function Scanner({ onCode, paused }: { onCode: (text: string) => void; paused: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const { state, torch, retry } = useQrCamera(video, onCode, paused);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState('');
  const noCamera = state === 'denied' || state === 'unavailable' || state === 'error';
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 p-3 sm:p-4">
      <div className="relative min-h-[300px] flex-1 overflow-hidden rounded-2xl bg-neutral-950">
        <video ref={video} playsInline muted className={cn('absolute inset-0 size-full object-cover', noCamera && 'hidden')} />
        {!noCamera && (
          <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="relative aspect-square w-[min(64%,280px)] rounded-3xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
              <span className="absolute -top-px -left-px size-8 rounded-tl-3xl border-t-4 border-l-4 border-white" />
              <span className="absolute -top-px -right-px size-8 rounded-tr-3xl border-t-4 border-r-4 border-white" />
              <span className="absolute -bottom-px -left-px size-8 rounded-bl-3xl border-b-4 border-l-4 border-white" />
              <span className="absolute -right-px -bottom-px size-8 rounded-br-3xl border-r-4 border-b-4 border-white" />
            </div>
          </div>
        )}
        {state === 'starting' && (
          <div className="absolute inset-0 flex items-center justify-center text-white/80">
            <Spinner className="size-5" />
          </div>
        )}
        {noCamera && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-white">
            <CameraOffIcon className="size-7 text-white/70" />
            <p className="max-w-xs text-sm text-white/80">
              {state === 'denied'
                ? 'Mitome needs the camera to read tickets. Allow it in your browser’s site settings, then try again.'
                : state === 'unavailable'
                  ? 'This device has no camera Mitome can use. Open this page on a phone, or type the code below.'
                  : 'The camera didn’t start. Try again.'}
            </p>
            <Button variant="secondary" size="sm" onClick={retry}>
              <RotateCcwIcon /> Try again
            </Button>
          </div>
        )}
        {state === 'running' && (
          <p className="absolute inset-x-0 bottom-4 flex items-center justify-center gap-1.5 text-sm text-white/85">
            <ScanLineIcon className="size-4" /> Hold the ticket’s code in the frame
          </p>
        )}
        {torch && (
          <Button variant="secondary" size="icon" className="absolute top-3 right-3 rounded-full" aria-label={torch.on ? 'Turn the light off' : 'Turn the light on'} onClick={torch.toggle}>
            {torch.on ? <FlashlightOffIcon /> : <FlashlightIcon />}
          </Button>
        )}
      </div>
      {typing || noCamera ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (typed.trim()) onCode(typed.trim());
            setTyped('');
          }}
        >
          <Input autoFocus value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Ticket link or code" aria-label="Ticket code" />
          <Button type="submit" disabled={!typed.trim()}>
            Check
          </Button>
        </form>
      ) : (
        <button type="button" onClick={() => setTyping(true)} className="flex items-center justify-center gap-1.5 text-[13px] text-muted-foreground hover:text-foreground">
          <KeyboardIcon className="size-3.5" /> Handheld scanner or pasted link
        </button>
      )}
    </div>
  );
}

function OutcomeSheet({
  outcome: o,
  netLabel,
  onNext,
  onUndo,
  undoing,
  onGuests,
  savingGuests,
}: {
  outcome: Outcome;
  netLabel: string;
  onNext: () => void;
  onUndo: (nullifier: string) => void;
  undoing: boolean;
  onGuests: (nullifier: string, n: number) => void;
  savingGuests: number | null;
}) {
  const tone = o.kind === 'admitted' ? 'ok' : o.kind === 'already' ? 'warn' : 'error';
  return (
    <div className="absolute inset-x-3 bottom-3 z-10 animate-in rounded-2xl border bg-background p-5 shadow-window duration-200 fade-in slide-in-from-bottom-4 sm:inset-x-4 sm:bottom-4" role="status" aria-live="assertive">
      <div className="flex items-start gap-4">
        {tone === 'ok' ? (
          <Seal className="size-14 shrink-0 -rotate-6 text-seal duration-300 animate-in zoom-in-150 fade-in" title="" aria-hidden />
        ) : (
          <span className={cn('flex size-12 shrink-0 items-center justify-center rounded-full', tone === 'warn' ? 'bg-warning/10 text-warning' : 'bg-destructive/10 text-destructive')}>
            {tone === 'warn' ? <AlertTriangleIcon className="size-6" /> : <XIcon className="size-6" />}
          </span>
        )}
        <div className="min-w-0 flex-1 space-y-1">
          <p className={cn('text-xl font-title tracking-tight', tone === 'ok' && 'text-seal', tone === 'warn' && 'text-warning', tone === 'error' && 'text-destructive')}>
            {o.kind === 'admitted' ? 'Let them in' : o.kind === 'already' ? 'Already checked in' : o.title}
          </p>
          <p className="text-sm text-muted-foreground">
            {o.kind === 'admitted' ? (
              <>
                Entry <span className="font-mono text-foreground">{o.entry}</span>, checked in at {clock(o.at)}.
              </>
            ) : o.kind === 'already' ? (
              <>
                Entry <span className="font-mono text-foreground">{o.entry}</span> came in at {clock(o.at)}
                {o.guests ? ` with ${o.guests} ${o.guests === 1 ? 'guest' : 'guests'}` : ''}. A ticket works once
                {o.guestsAllowed > o.guests ? '; a guest arriving late can still be added below.' : '.'}
              </>
            ) : (
              o.detail
            )}
          </p>
          {o.kind !== 'rejected' && (
            <p className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
              {o.source === 'midnight' ? (
                <>
                  <MidnightMark className="size-3 text-midnight" title="" aria-hidden /> Ticket checked against {netLabel} on this phone
                </>
              ) : (
                <>
                  <CheckIcon className="size-3" /> Ticket checked by Mitome
                </>
              )}
            </p>
          )}
        </div>
      </div>
      {o.kind !== 'rejected' && o.guestsAllowed > 0 && (
        <div className="mt-4 space-y-2">
          <p className="text-sm font-medium">How many came with them?</p>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Guests with this ticket">
            {Array.from({ length: o.guestsAllowed + 1 }, (_, n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={o.guests === n}
                disabled={savingGuests !== null || (o.kind === 'already' && n < o.guests)}
                onClick={() => onGuests(o.nullifier, n)}
                className={cn(
                  'flex h-9 min-w-12 items-center justify-center rounded-lg border px-3 text-sm font-medium tabular-nums transition-colors disabled:opacity-40',
                  o.guests === n ? 'border-seal bg-seal/10 text-seal' : 'hover:bg-muted',
                )}
              >
                {savingGuests === n ? <Spinner /> : n === 0 ? 'Nobody' : `+${n}`}
              </button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            This ticket brings up to {o.guestsAllowed} {o.guestsAllowed === 1 ? 'guest' : 'guests'}: {1 + o.guests} of {1 + o.guestsAllowed} in.
          </p>
        </div>
      )}
      <div className="mt-4 flex gap-2">
        {o.kind === 'admitted' && (
          <Button variant="outline" onClick={() => onUndo(o.nullifier)} disabled={undoing}>
            {undoing ? <Spinner /> : <Undo2Icon />} Undo
          </Button>
        )}
        <Button className="flex-1" onClick={onNext} autoFocus>
          Next guest
        </Button>
      </div>
    </div>
  );
}

/** Every ticket, looked up by entry number: who's in (and with how many), who isn't yet. */
function TicketList({ state: d, onUndo, undoing }: { state: DoorState; onUndo: (nullifier: string) => void; undoing?: string }) {
  const [q, setQ] = useState('');
  const rows = useMemo(() => {
    const ins = new Map(d.checkIns.map((c) => [c.nullifier, c]));
    const all = d.tickets.map((t) => ({ ...t, in: ins.get(t.nullifier) ?? null }));
    // Checked in first (latest on top), then the rest by entry number.
    return all.sort((a, b) => (a.in && b.in ? b.in.checkedInAt.localeCompare(a.in.checkedInAt) : a.in ? -1 : b.in ? 1 : a.entry.localeCompare(b.entry)));
  }, [d.tickets, d.checkIns]);
  const needle = q.trim().toLowerCase();
  const shown = needle ? rows.filter((r) => r.entry.includes(needle)) : rows;
  if (rows.length === 0)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
        <Seal variant="solid" className="size-8 text-muted-foreground/40" title="" aria-hidden />
        <p className="text-sm font-medium">No tickets yet</p>
        <p className="text-[13px] text-muted-foreground">{d.form.draw && !d.drawn ? 'Tickets go to the winners once the draw is done.' : 'Each entry gets a ticket; they show up here.'}</p>
      </div>
    );
  return (
    <div>
      <div className="sticky top-0 z-10 space-y-2 border-b bg-background px-4 py-3 sm:px-5">
        <p className="hidden text-sm font-medium lg:block">
          Tickets <span className="text-muted-foreground tabular-nums">· {d.checkIns.length} of {d.holders} in</span>
        </p>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-subtle-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Entry number, like 49f2" className="pl-8 font-mono" aria-label="Find a ticket by entry number" />
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="p-6 text-center text-sm text-muted-foreground">No ticket with that entry number.</p>
      ) : (
        <ul className="divide-y">
          {shown.map((r) => (
            <li key={r.nullifier} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <span className="flex min-w-0 items-center gap-3">
                {r.in ? <Seal variant="solid" className="size-5 shrink-0 text-seal" title="" aria-hidden /> : <span className="size-5 shrink-0 rounded-full border-2 border-dashed border-border" aria-hidden />}
                <span className="min-w-0">
                  <span className="block font-mono text-[13px]">{r.entry}</span>
                  <span className="block text-xs text-muted-foreground">
                    {r.in ? `In at ${clock(r.in.checkedInAt)}${r.in.guests ? `, +${r.in.guests}` : ''}${r.in.manual ? ' · by the team' : ''}` : 'Not in yet'}
                  </span>
                </span>
              </span>
              {r.in && (
                <Button variant="ghost" size="sm" onClick={() => onUndo(r.nullifier)} disabled={undoing === r.nullifier}>
                  {undoing === r.nullifier ? <Spinner /> : <Undo2Icon />} Undo
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
