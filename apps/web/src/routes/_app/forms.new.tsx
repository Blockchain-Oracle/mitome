import { useMemo, useState } from 'react';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { CalendarIcon, ClockIcon, FileTextIcon, LayoutTemplateIcon, MapPinIcon, ShuffleIcon, TicketIcon, UsersIcon } from 'lucide-react';
import { FORM_DOCUMENT_VERSION, FormDocumentSchema, type Block } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Switch } from '@mitome/ui/components/switch';
import { Spinner } from '@mitome/ui/components/spinner';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { toast } from '@mitome/ui/components/sonner';
import { cn } from '@mitome/ui/lib/utils';
import { useCreateForm } from '@/features/forms/queries';
import { check, closesIn, eveningIn, q } from '@/features/templates/documents';

/**
 * New form, on one screen (Luma's Create Event): a cover, a name, the event's time and place,
 * the checks people prove and how spots are handed out, then one Create button. Everything
 * else (questions, logic, design) is in the form's own page afterwards.
 */
export const Route = createFileRoute('/_app/forms/new')({
  staticData: { title: 'New form' },
  component: NewForm,
});

const COVERS = ['asanoha-shu', 'seigaiha-night', 'uroko-shu', 'ichimatsu-night', 'kikko-ink', 'seigaiha-kon', 'shippo-ink', 'asanoha-night'].map((c) => `/covers/${c}.svg`);

type Kind = 'event' | 'form';
type Spots = 'open' | 'first' | 'draw';
type CheckId = 'age' | 'person' | 'country';

const CHECKS: { id: CheckId; label: string; hint: string; make: () => Block }[] = [
  { id: 'age', label: 'Over 18', hint: 'Passport on their phone; only “yes” is shared', make: () => check.age(18) },
  { id: 'person', label: 'One real person', hint: 'One entry each, no bots or second accounts', make: () => check.person() },
  { id: 'country', label: 'Allowed country', hint: 'Only “allowed” is shared, never the country', make: () => check.country() },
];

/** `2026-12-14T19:00` in this browser's zone, for a datetime-local input. */
const toLocalInput = (unix: number) => {
  const d = new Date(unix * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fromLocalInput = (v: string) => Math.floor(new Date(v).getTime() / 1000);

function NewForm() {
  const navigate = useNavigate();
  const create = useCreateForm();
  const defaults = useMemo(() => eveningIn(14, 4), []);
  const timeZone = defaults.timeZone;
  const [kind, setKind] = useState<Kind>('event');
  const [cover, setCover] = useState(0);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [startsAt, setStartsAt] = useState(toLocalInput(defaults.startsAt));
  const [endsAt, setEndsAt] = useState(toLocalInput(defaults.endsAt));
  const [place, setPlace] = useState('');
  const [checks, setChecks] = useState<Record<CheckId, boolean>>({ age: false, person: true, country: false });
  const [spots, setSpots] = useState<Spots>('open');
  const [count, setCount] = useState(50);
  const [tickets, setTickets] = useState(true);

  const isEvent = kind === 'event';
  const start = fromLocalInput(startsAt);
  const end = fromLocalInput(endsAt);
  const timeProblem = isEvent && end <= start ? 'The event must end after it starts' : null;

  const submit = () => {
    const name = title.trim() || (isEvent ? 'Untitled event' : 'Untitled form');
    const blocks: Block[] = [
      q.short('Your name', true),
      ...CHECKS.filter((c) => checks[c.id]).map((c) => c.make()),
    ];
    // A draw picks winners when entries close: by default the day before the event, or in a week.
    const drawCloses = isEvent ? start - 24 * 3600 : closesIn(7);
    const settings: Record<string, unknown> = {
      ...(isEvent && { event: { startsAt: start, endsAt: end, place: place.trim() || undefined, timeZone }, tickets }),
      ...(spots === 'first' && { responseLimit: count }),
      ...(spots === 'draw' && { draw: { winners: count }, closesAt: Math.max(drawCloses, closesIn(1)) }),
    };
    const parsed = FormDocumentSchema.safeParse({
      version: FORM_DOCUMENT_VERSION,
      title: name,
      welcome: { enabled: true, title: name, description: description.trim() || undefined, buttonLabel: isEvent ? 'Register' : 'Start' },
      blocks,
      endings: [{ id: `end_${Date.now().toString(36)}`, type: 'thank_you', title: isEvent ? 'You’re on the list.' : 'Thanks, your answer is in.' }],
      settings,
      theme: { coverImageUrl: COVERS[cover] },
    });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? 'Something in the form isn’t valid');
      return;
    }
    create.mutate(parsed.data, {
      onSuccess: (form) => void navigate({ to: '/forms/$formId', params: { formId: form.id } }),
      onError: (err) => toast.error(err.message),
    });
  };

  return (
    <div className="mx-auto grid w-full max-w-[940px] gap-8 px-4 py-8 sm:px-6 md:grid-cols-[300px_minmax(0,1fr)] md:py-10">
      {/* Left: the cover, as on the form's own page */}
      <div className="space-y-3">
        <div className="relative aspect-[5/2] overflow-hidden rounded-2xl bg-muted shadow-float md:aspect-square">
          <img src={COVERS[cover]} alt="" className="size-full object-cover" />
          <Button
            size="icon-sm"
            variant="secondary"
            onClick={() => setCover((c) => (c + 1) % COVERS.length)}
            className="absolute right-3 bottom-3 rounded-full shadow-sm"
            aria-label="Another cover"
            title="Another cover"
          >
            <ShuffleIcon />
          </Button>
        </div>
        <Link
          to="/templates"
          className="flex items-center gap-3 rounded-xl border bg-card px-3.5 py-3 text-sm transition-colors hover:border-border-strong"
        >
          <LayoutTemplateIcon className="size-4 text-muted-foreground" />
          <span className="flex-1">
            <span className="block font-medium">Start from a template</span>
            <span className="block text-xs text-muted-foreground">RSVP, lottery, meetup, giveaway…</span>
          </span>
        </Link>
      </div>

      {/* Right: what it is */}
      <div className="min-w-0 space-y-5">
        <div className="inline-flex rounded-lg bg-muted p-0.5" role="radiogroup" aria-label="What are you making">
          {([
            ['event', 'Event', CalendarIcon],
            ['form', 'Form', FileTextIcon],
          ] as const).map(([value, label, Icon]) => (
            <button
              key={value}
              role="radio"
              aria-checked={kind === value}
              onClick={() => setKind(value)}
              className={cn(
                'flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground transition-colors',
                kind === value && 'bg-background dark:bg-accent text-foreground shadow-sm',
              )}
            >
              <Icon className="size-3.5" />
              {label}
            </button>
          ))}
        </div>

        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={isEvent ? 'Event name' : 'Form name'}
          aria-label="Name"
          maxLength={120}
          className="w-full bg-transparent text-[34px] leading-tight font-semibold tracking-[-0.02em] outline-none placeholder:text-subtle-foreground/70"
        />

        {isEvent && (
          <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
            <div className="divide-y rounded-xl border bg-card">
              <label className="flex items-center gap-3 px-3.5 py-2.5">
                <span className="w-12 text-sm text-muted-foreground">Start</span>
                <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none" />
              </label>
              <label className="flex items-center gap-3 px-3.5 py-2.5">
                <span className="w-12 text-sm text-muted-foreground">End</span>
                <input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className="min-w-0 flex-1 bg-transparent text-sm font-medium outline-none" aria-invalid={!!timeProblem} />
              </label>
            </div>
            <div className="flex items-center gap-2 rounded-xl border bg-card px-3.5 py-2.5 text-sm sm:flex-col sm:items-start sm:justify-center">
              <ClockIcon className="size-4 text-muted-foreground" />
              <span className="font-medium">{timeZone.split('/').pop()?.replaceAll('_', ' ')}</span>
            </div>
            {timeProblem && <p className="text-sm text-destructive sm:col-span-2">{timeProblem}</p>}
            <label className="flex items-center gap-3 rounded-xl border bg-card px-3.5 py-2.5 sm:col-span-2">
              <MapPinIcon className="size-4 shrink-0 text-muted-foreground" />
              <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="Where: a venue and address, or “Online”" maxLength={200} className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
            </label>
          </div>
        )}

        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Add a description"
          rows={2}
          maxLength={600}
          className="w-full resize-none rounded-xl border bg-card px-3.5 py-2.5 text-sm outline-none placeholder:text-muted-foreground focus:border-border-strong"
        />

        <section aria-labelledby="checks-h" className="space-y-2">
          <h2 id="checks-h" className="flex items-center gap-2 text-sm font-medium">
            <MidnightMark className="size-4 text-midnight" title="" aria-hidden />
            What people prove
            <span className="font-normal text-muted-foreground">· a zero-knowledge proof on their own device</span>
          </h2>
          <div className="divide-y rounded-xl border bg-card">
            {CHECKS.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-3 px-3.5 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{c.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{c.hint}</span>
                </span>
                <Switch checked={checks[c.id]} onCheckedChange={(v) => setChecks((s) => ({ ...s, [c.id]: v }))} aria-label={c.label} />
              </label>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">More checks (work email, accounts, tokens, wallet lists) are in the form’s questions.</p>
        </section>

        <section aria-labelledby="options-h" className="space-y-2">
          <h2 id="options-h" className="text-sm font-medium">Options</h2>
          <div className="divide-y rounded-xl border bg-card">
            <div className="flex flex-wrap items-center gap-3 px-3.5 py-3">
              <UsersIcon className="size-4 text-muted-foreground" />
              <span className="flex-1 text-sm font-medium">Spots</span>
              <div className="inline-flex rounded-lg bg-muted p-0.5 text-[13px]" role="radiogroup" aria-label="Spots">
                {([
                  ['open', 'Unlimited'],
                  ['first', 'First come'],
                  ['draw', 'Fair draw'],
                ] as const).map(([value, label]) => (
                  <button
                    key={value}
                    role="radio"
                    aria-checked={spots === value}
                    onClick={() => setSpots(value)}
                    className={cn('rounded-md px-2.5 py-1 font-medium text-muted-foreground', spots === value && 'bg-background dark:bg-accent text-foreground shadow-sm')}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {spots !== 'open' && (
                <label className="flex items-center gap-2 text-sm text-muted-foreground">
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={count}
                    onChange={(e) => setCount(Math.max(1, Math.min(10_000, Number(e.target.value) || 1)))}
                    className="w-20 rounded-md border bg-background px-2 py-1 text-right text-foreground tabular-nums outline-none focus:border-border-strong"
                    aria-label={spots === 'draw' ? 'Winners' : 'Spots'}
                  />
                  {spots === 'draw' ? 'winners' : 'spots'}
                </label>
              )}
            </div>
            {spots === 'draw' && (
              <p className="px-3.5 py-2.5 text-xs text-muted-foreground">
                Entries close {isEvent ? 'the day before the event' : 'in a week'}; then the next Midnight block picks the winners, so nobody can rig it.
              </p>
            )}
            {isEvent && (
              <label className="flex cursor-pointer items-center gap-3 px-3.5 py-3">
                <TicketIcon className="size-4 text-muted-foreground" />
                <span className="flex-1">
                  <span className="block text-sm font-medium">Tickets</span>
                  <span className="block text-xs text-muted-foreground">A QR for the door that a screenshot can’t reuse</span>
                </span>
                <Switch checked={tickets} onCheckedChange={setTickets} aria-label="Tickets" />
              </label>
            )}
          </div>
        </section>

        <Button size="lg" className="h-12 w-full text-base" onClick={submit} disabled={create.isPending || !!timeProblem}>
          {create.isPending && <Spinner />}
          {isEvent ? 'Create event' : 'Create form'}
        </Button>
      </div>
    </div>
  );
}
