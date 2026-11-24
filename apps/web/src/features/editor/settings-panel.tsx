import { useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useRouteContext } from '@tanstack/react-router';
import { ChevronDownIcon, CirclePauseIcon, CirclePlayIcon, LockIcon, TicketIcon } from 'lucide-react';
import { cn } from '@mitome/ui/lib/utils';
import type { FormDocument, Settings } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Label } from '@mitome/ui/components/label';
import { Switch } from '@mitome/ui/components/switch';
import { Textarea } from '@mitome/ui/components/textarea';
import { ToggleGroup, ToggleGroupItem } from '@mitome/ui/components/toggle-group';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@mitome/ui/components/dialog';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import type { FormDetail } from '@/lib/api';
import { formKeys } from '@/features/forms/queries';
import { runOwnerAction } from '@/features/forms/owner-actions';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { fromWallClock, toWallClock } from '@mitome/form-schema';
import { browserTimeZone, usableZone } from '@/features/tickets/event';
import { TimeZonePicker } from './time-zone-picker';

const toLocalInput = (unix?: number) => {
  if (!unix) return '';
  const d = new Date(unix * 1000);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const fromLocalInput = (v: string) => (v ? Math.floor(new Date(v).getTime() / 1000) : undefined);

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid gap-5 border-b py-7 last:border-b-0 md:grid-cols-[200px_minmax(0,1fr)]">
      <div className="space-y-1">
        <h2 className="text-sm font-medium">{title}</h2>
        {description && <p className="text-[13px] text-muted-foreground">{description}</p>}
      </div>
      <div className="min-w-0 space-y-5">{children}</div>
    </section>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-sm">{label}</Label>
      {children}
      {hint && <p className="text-xs text-subtle-foreground">{hint}</p>}
    </div>
  );
}

export function SettingsPanel({ form, doc, update }: { form: FormDetail; doc: FormDocument; update: (change: (d: FormDocument) => FormDocument) => void }) {
  const s = doc.settings;
  const set = (patch: Partial<Settings>) => update((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  const sealed = form.contractAddress ? 'Sealed into the contract. After answers arrive, changing it needs a copy.' : 'Sealed into the contract when you publish.';

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-6">
        {form.contractAddress && <LiveControls form={form} />}
        <FairEntry settings={s} set={set} sealed={sealed} />
        <EventAndTickets settings={s} set={set} />
        <Section title="When it’s open" description="Midnight enforces these times.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Opens" hint={sealed}>
              <Input type="datetime-local" value={toLocalInput(s.opensAt)} onChange={(e) => set({ opensAt: fromLocalInput(e.target.value) })} />
            </Field>
            <Field label="Closes">
              <Input type="datetime-local" value={toLocalInput(s.closesAt)} onChange={(e) => set({ closesAt: fromLocalInput(e.target.value) })} />
            </Field>
          </div>
          <Field label="Message after it closes">
            <Textarea rows={2} value={s.closedMessage} onChange={(e) => set({ closedMessage: e.target.value })} />
          </Field>
        </Section>
        <Section title="Contact" description="How people reach you about this form.">
          <Field label="Email, link or handle" hint="Shown on receipts and after someone enters. Optional.">
            <Input maxLength={200} value={s.contact ?? ''} placeholder="events@acme.xyz" onChange={(e) => set({ contact: e.target.value || undefined })} />
          </Field>
        </Section>
        <Section title="How it feels" description="While people answer.">
          <Field label="Layout">
            <ToggleGroup type="single" variant="outline" value={s.layout} onValueChange={(layout) => layout && set({ layout: layout as Settings['layout'] })}>
              <ToggleGroupItem value="one_per_screen">One question at a time</ToggleGroupItem>
              <ToggleGroupItem value="single_page">All on one page</ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <Toggle label="Progress bar" checked={s.progressBar} onChange={(progressBar) => set({ progressBar })} />
          <Toggle label="Let people go back" checked={s.allowBack} onChange={(allowBack) => set({ allowBack })} />
        </Section>
        <Section title="Words" description="Buttons and messages, in your form’s language.">
          <details className="group rounded-lg border">
            <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
              <span>
                “{s.strings.next}”, “{s.strings.submit}” and 2 more
              </span>
              <ChevronDownIcon className="size-4 transition-transform group-open:rotate-180" />
            </summary>
            <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
              <Field label="Next button">
                <Input value={s.strings.next} maxLength={30} onChange={(e) => set({ strings: { ...s.strings, next: e.target.value } })} />
              </Field>
              <Field label="Submit button">
                <Input value={s.strings.submit} maxLength={30} onChange={(e) => set({ strings: { ...s.strings, submit: e.target.value } })} />
              </Field>
              <Field label="When a required answer is missing">
                <Input value={s.strings.required} maxLength={80} onChange={(e) => set({ strings: { ...s.strings, required: e.target.value } })} />
              </Field>
              <Field label="“Other” choice">
                <Input value={s.strings.otherChoice} maxLength={30} onChange={(e) => set({ strings: { ...s.strings, otherChoice: e.target.value } })} />
              </Field>
            </div>
          </details>
        </Section>
      </div>
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between gap-4 text-sm">
      {label}
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

/** Pause, resume or close a live form: owner actions, signed here and recorded on Midnight. */
function LiveControls({ form }: { form: FormDetail }) {
  const { me, keys } = useRouteContext({ from: '/_app' });
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<'PAUSED' | 'OPEN' | 'CLOSED' | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);

  const change = async (phase: 'PAUSED' | 'OPEN' | 'CLOSED') => {
    if (!me.workspace) return;
    setPending(phase);
    const label = { PAUSED: 'Pausing', OPEN: 'Resuming', CLOSED: 'Closing' }[phase];
    const id = toast.loading(`${label} the form on Midnight…`);
    try {
      const result = await runOwnerAction({ id: form.id, contractAddress: form.contractAddress! }, me.workspace.id, keys, { action: 'setPhase', phase });
      if (result.status === 'done') toast.success({ PAUSED: 'Paused. New answers are refused.', OPEN: 'Open again.', CLOSED: 'Closed for good.' }[phase], { id });
      else toast.error(result.error ?? 'That didn’t go through. Try again.', { id });
      await queryClient.invalidateQueries({ queryKey: formKeys.all });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'That didn’t go through.', { id });
    } finally {
      setPending(null);
      setConfirmClose(false);
    }
  };

  const busy = pending !== null || form.status === 'publishing';
  return (
    <Section title="Answers" description="Signed here, enforced on Midnight.">
      <div className="flex flex-wrap gap-2">
        {form.status === 'paused' ? (
          <Button variant="outline" disabled={busy} onClick={() => void change('OPEN')}>
            {pending === 'OPEN' ? <Spinner /> : <CirclePlayIcon />}
            Resume answers
          </Button>
        ) : (
          <Button variant="outline" disabled={busy || form.status === 'closed'} onClick={() => void change('PAUSED')}>
            {pending === 'PAUSED' ? <Spinner /> : <CirclePauseIcon />}
            Pause answers
          </Button>
        )}
        <Button variant="outline" className="text-destructive" disabled={busy || form.status === 'closed'} onClick={() => setConfirmClose(true)}>
          <LockIcon />
          Close for good
        </Button>
      </div>
      <Dialog open={confirmClose} onOpenChange={(o) => !pending && setConfirmClose(o)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Close this form for good?</DialogTitle>
            <DialogDescription>Its contract will refuse every new answer, and it can’t be reopened. The answers you have stay yours.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmClose(false)} disabled={pending !== null}>
              Keep it open
            </Button>
            <Button variant="destructive" onClick={() => void change('CLOSED')} disabled={pending !== null}>
              {pending === 'CLOSED' && <Spinner />}
              Close for good
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Section>
  );
}

type EntryMode = 'open' | 'first' | 'draw';
const MODES: { id: EntryMode; label: string; hint: string }[] = [
  { id: 'open', label: 'No limit', hint: 'Anyone can answer, once each.' },
  { id: 'first', label: 'First come', hint: 'The first ones in get the spots.' },
  { id: 'draw', label: 'Fair draw', hint: 'Midnight picks winners after close.' },
];

/**
 * How scarce spots are handed out. "First come": the first N answers get in.
 * "Draw": anyone can enter until the closing time, then Midnight's next block
 * picks the winners (packages/contract SPEC.md, "Fair draw").
 */
function FairEntry({ settings: s, set, sealed }: { settings: Settings; set: (patch: Partial<Settings>) => void; sealed: string }) {
  const mode: EntryMode = s.draw ? 'draw' : s.responseLimit !== undefined ? 'first' : 'open';
  const choose = (next: EntryMode) => {
    if (next === 'open') set({ draw: undefined, responseLimit: undefined });
    if (next === 'first') set({ draw: undefined, responseLimit: s.responseLimit ?? 100 });
    if (next === 'draw') set({ responseLimit: undefined, draw: { winners: s.draw?.winners ?? 10 } });
  };
  return (
    <Section title="Spots" description="Tickets, seats, invites: how they’re handed out.">
      <div role="radiogroup" aria-label="How spots are handed out" className="grid gap-2 sm:grid-cols-3">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            onClick={() => choose(m.id)}
            className={cn(
              'flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors outline-none hover:border-foreground/30 focus-visible:ring-3 focus-visible:ring-ring/40',
              mode === m.id && 'border-foreground bg-muted/50',
            )}
          >
            <span className="flex w-full items-center justify-between text-sm font-medium">
              {m.label}
              <span aria-hidden className={cn('size-3.5 rounded-full border', mode === m.id ? 'border-4 border-foreground' : 'border-border-strong')} />
            </span>
            <span className="text-xs text-muted-foreground">{m.hint}</span>
          </button>
        ))}
      </div>
      {mode === 'first' && (
        <>
          <Field label="Spots" hint="People see how many are left.">
            <Input
              type="number"
              min={1}
              className="max-w-40"
              value={s.responseLimit ?? ''}
              onChange={(e) => set({ responseLimit: e.target.value ? Math.max(1, Number(e.target.value)) : undefined })}
            />
          </Field>
          <Field label="Message when full">
            <Textarea rows={2} value={s.fullMessage} onChange={(e) => set({ fullMessage: e.target.value })} />
          </Field>
        </>
      )}
      {mode === 'draw' && (
        <>
          <Field label="Winners" hint={sealed}>
            <Input
              type="number"
              min={1}
              max={10_000}
              className="max-w-40"
              value={s.draw?.winners ?? ''}
              onChange={(e) => set({ draw: { winners: Math.min(10_000, Math.max(1, Number(e.target.value) || 1)) } })}
            />
          </Field>
          <p className="flex gap-2 rounded-lg bg-midnight-soft px-3.5 py-3 text-[13px] text-foreground/80">
            <MidnightMark className="mt-0.5 size-4 text-midnight" title="" aria-hidden />A minute after entries close, Midnight’s next block picks the winners. Nobody can know it in advance, and anyone can
            check.
          </p>
          {!s.closesAt && <p className="text-sm text-warning">Set a closing time in “When it’s open” below. The draw happens right after it.</p>}
        </>
      )}
    </Section>
  );
}

/** "One code gets them and a guest in. 20 spots, up to 40 people." */
function guestsHint(guests: number, spots?: number) {
  if (!guests) return 'Each ticket gets one person in.';
  const who = guests === 1 ? 'them and a guest' : `them and up to ${guests} guests`;
  return `One code gets ${who} in; the door counts heads.${spots ? ` ${spots} spots, up to ${spots * (1 + guests)} people.` : ''}`;
}

/**
 * The event a form lets people into, and its tickets: each spot gets a ticket that the team scans at the
 * door (the draw's winners, or every entry when there's no draw). The ticket is checked against Midnight.
 */
function EventAndTickets({ settings: s, set }: { settings: Settings; set: (patch: Partial<Settings>) => void }) {
  const ev = s.event;
  // The times are typed as the clock reads in the event's zone (this computer's, for a new event); people
  // elsewhere see them labelled with that zone, and their own time beside.
  const zone = usableZone(ev?.timeZone) ?? browserTimeZone();
  const setEvent = (patch: Partial<NonNullable<Settings['event']>>) => {
    const next = { ...ev, timeZone: zone, ...patch };
    set({ event: next.startsAt ? (next as NonNullable<Settings['event']>) : undefined });
  };
  // A new zone keeps the clock times ("19:00"), so the moment moves with it.
  const moveZone = (to: string) => {
    if (!ev) return;
    const shift = (t?: number) => (t ? fromWallClock(toWallClock(t, zone), to) : undefined);
    set({ event: { ...ev, timeZone: to, startsAt: shift(ev.startsAt)!, endsAt: shift(ev.endsAt) } });
  };
  const holders = s.draw ? 'Each winner of the draw' : s.responseLimit !== undefined ? 'Each of the first spots' : 'Everyone who enters';
  return (
    <Section title="Event and tickets" description="Where your spots get people in.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Starts">
          <Input type="datetime-local" value={toWallClock(ev?.startsAt, zone)} onChange={(e) => setEvent({ startsAt: fromWallClock(e.target.value, zone) })} />
        </Field>
        <Field label="Ends" hint="Optional.">
          <Input type="datetime-local" disabled={!ev} value={toWallClock(ev?.endsAt, zone)} onChange={(e) => setEvent({ endsAt: fromWallClock(e.target.value, zone) })} />
        </Field>
      </div>
      {ev && (
        <p className="-mt-2 text-xs text-subtle-foreground">
          Times are in <TimeZonePicker value={zone} onChange={moveZone} />. People elsewhere also see their own time.
        </p>
      )}
      <Field label="Place" hint="A venue and address, or “Online”.">
        <Input disabled={!ev} maxLength={200} value={ev?.place ?? ''} placeholder="Shibuya Stream Hall, 3-21-3 Shibuya, Tokyo" onChange={(e) => setEvent({ place: e.target.value || undefined })} />
      </Field>
      <label className="flex items-start justify-between gap-4 rounded-lg border p-3.5">
        <span className="flex gap-3">
          <TicketIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span className="space-y-0.5">
            <span className="block text-sm font-medium">Give each spot a ticket</span>
            <span className="block text-[13px] text-muted-foreground">
              {holders} gets a ticket with a QR code. You scan it at the door from your phone, and each ticket works once.
            </span>
          </span>
        </span>
        <Switch checked={s.tickets} onCheckedChange={(tickets) => set({ tickets })} />
      </label>
      {s.tickets && (
        <Field label="Guests per ticket" hint={guestsHint(s.guests ?? 0, s.responseLimit)}>
          <ToggleGroup
            type="single"
            variant="outline"
            value={String(s.guests ?? 0)}
            onValueChange={(v) => v && set({ guests: Number(v) || undefined })}
            className="flex-wrap"
            aria-label="Guests each ticket may bring"
          >
            {[...new Set([0, 1, 2, 3, 4, s.guests ?? 0])].sort((a, b) => a - b).map((n) => (
              <ToggleGroupItem key={n} value={String(n)} className="px-3 tabular-nums">
                {n === 0 ? 'None' : `+${n}`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </Field>
      )}
      {s.tickets && (
        <p className="flex gap-2 rounded-lg bg-midnight-soft px-3.5 py-3 text-[13px] text-foreground/80">
          <MidnightMark className="mt-0.5 size-4 shrink-0 text-midnight" title="" aria-hidden />
          The ticket is signed by the key only the guest’s browser holds, and the door checks it against their entry on Midnight. No names are needed.
        </p>
      )}
    </Section>
  );
}
