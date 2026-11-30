// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The form a person fills in: one question per screen (or one page), in the
// owner's theme, keyboard first. Nothing here says "proof" or "wallet" until
// the person has pressed Submit, and then only if the proof isn't ready yet.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { AnimatePresence, LazyMotion, domAnimation, m as motion, useIsPresent, useReducedMotion } from 'motion/react';
import { ArrowRightIcon, ArrowUpRightIcon, BadgeCheckIcon, CalendarDaysIcon, MapPinIcon, TicketIcon, CheckIcon, ChevronDownIcon, ChevronRightIcon, ChevronUpIcon, ClockIcon, CornerDownLeftIcon, LockIcon, PauseIcon, ShieldCheckIcon, XIcon } from 'lucide-react';
import { checksOf, type Block, type Ending } from '@mitome/form-schema';
import { cn } from '@mitome/ui/lib/utils';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { Seal } from '@mitome/ui/components/seal';
import { themeStyle } from './theme';
import { AnswerInput } from './inputs';
import { FormButton, VerificationStep } from './verify-step';
import { postToHost, useRespondent, type Blocker, type Mode, type Respondent } from './use-respondent';
import { deleteMyAnswer } from './delete';
import type { PublicForm, ReceiptStatus } from './types';
import { networkOf } from '@/lib/networks';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { eventWhen, mapsUrl } from '@/features/tickets/event';
import { AddToCalendar } from '@/features/tickets/add-to-calendar';
import { RemindMe } from '@/features/tickets/remind-me';
import { ShareButton } from '@/features/tickets/share-button';
import { ContactOrganiser } from '@/features/tickets/contact';
import { checkCopy } from './check-copy';
import { seconds, useProofClock } from './proof-clock';

interface Props {
  form: PublicForm;
  mode?: Mode;
  embedded?: boolean;
}

export function FormPage({ form, mode = 'live', embedded = false }: Props) {
  const r = useRespondent(form, mode, { wakeOnStart: embedded });
  const doc = r.doc;
  const root = useRef<HTMLDivElement>(null);
  const single = doc.settings.layout === 'single_page';
  // With the proof already made, sending takes a moment: no overlay for that.
  const slowSend = useDelayedFlag(!!r.sending, 600);
  const sealing = !!r.sending && (!!r.sending.error || r.sending.stage !== 'sending' || slowSend);
  const clock = useProofClock(r.proofStage);

  // No auto-resize for embeds: a height that grows with the answers (a logic
  // jump, an "Other" box, a long reply) would tell the host page about them.
  // Embedded forms fill the frame the host gives them and scroll inside it.

  const bg = doc.theme.backgroundImageUrl
    ? {
        backgroundImage: `url(${JSON.stringify(doc.theme.backgroundImageUrl)})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }
    : {};

  return (
    // LazyMotion with only the DOM animation features keeps Motion small on this page.
    <LazyMotion features={domAnimation} strict>
      <div
        ref={root}
        style={{ ...themeStyle(doc.theme), ...bg }}
        className={cn(
          'relative flex flex-col antialiased selection:bg-[color-mix(in_srgb,var(--form-accent)_25%,transparent)]',
          embedded ? (single ? 'h-svh overflow-y-auto' : 'h-svh overflow-hidden') : 'min-h-svh',
        )}
      >
        {doc.settings.progressBar && !r.blocker && r.screen.kind === 'block' && !single && (
          <div
            className="absolute inset-x-0 top-0 z-20 h-1 bg-current/10"
            role="progressbar"
            aria-valuenow={Math.round(r.progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progress"
          >
            <div className="h-full bg-[var(--form-accent)] transition-[width] duration-500 ease-out" style={{ width: `${r.progress * 100}%` }} />
          </div>
        )}
        {doc.theme.logoUrl && (
          <header className="absolute top-0 left-0 z-10 p-5 md:p-8">
            <img src={doc.theme.logoUrl} alt="" className="h-8 w-auto max-w-40 object-contain" />
          </header>
        )}
        {form.owner && <OwnerBadge owner={form.owner} contractAddress={form.contractAddress} network={form.network} />}
      <main className="flex min-h-0 flex-1 flex-col">
          {r.blocker ? (
            <Centered>
              <BlockerScreen blocker={r.blocker} r={r} />
            </Centered>
          ) : r.screen.kind === 'ending' ? (
            <Centered>
              <EndingScreen r={r} embedded={embedded} proofMs={clock.took} />
            </Centered>
          ) : single ? (
            <SinglePage r={r} />
          ) : (
            <OnePerScreen r={r} />
          )}
        </main>
        <Footer r={r} single={single} clock={clock} />
        {r.engineError && !r.blocker && r.screen.kind !== 'ending' && (
          <div role="alert" className="absolute inset-x-0 bottom-20 z-20 flex justify-center px-4">
            <div className="flex max-w-md items-center gap-3 rounded-[var(--form-radius)] border border-current/15 bg-[var(--form-bg)] px-4 py-3 text-sm shadow-lg">
              <span className="opacity-80">{r.engineError}</span>
              <button onClick={r.retryEngine} className="shrink-0 font-medium underline underline-offset-4">
                Try again
              </button>
            </div>
          </div>
        )}
        <AnimatePresence>{sealing && <SealingMoment r={r} proofMs={clock.running} onRetry={() => (r.retrySend(), single ? r.submitAll() : r.next())} />}</AnimatePresence>
      </div>
    </LazyMotion>
  );
}

function useDelayedFlag(on: boolean, ms: number) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) return setLate(false);
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return on && late;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto px-6 py-16 md:px-12">
      <div className="w-full max-w-[640px]">{children}</div>
    </div>
  );
}

// --- One question per screen ---------------------------------------------------

function OnePerScreen({ r }: { r: Respondent }) {
  const reduce = useReducedMotion();
  const key = r.screen.kind === 'block' ? r.screen.id : r.screen.kind;
  const y = reduce ? 0 : 40 * r.direction;

  // Enter moves on; Shift+Enter is a new line in long answers.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.isComposing || r.sending) return;
      const t = e.target as HTMLElement;
      if (t.tagName === 'BUTTON' || t.tagName === 'A') return;
      if (t.tagName === 'TEXTAREA' && e.shiftKey) return;
      e.preventDefault();
      if (r.screen.kind === 'welcome') r.start();
      else r.next();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [r]);

  // The next screen mounts at once and slides in while the last one leaves, so
  // its input has focus immediately and no keystroke lands on the old screen.
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <AnimatePresence initial={false} custom={r.direction}>
        <motion.div
          key={key}
          initial={{ opacity: 0, y }}
          animate={{
            opacity: 1,
            y: 0,
            transition: {
              duration: reduce ? 0.12 : 0.4,
              ease: [0.22, 1, 0.36, 1],
              delay: reduce ? 0 : 0.06,
            },
          }}
          exit={{
            opacity: 0,
            y: -y,
            transition: { duration: reduce ? 0.1 : 0.25, ease: [0.4, 0, 1, 1] },
          }}
          // Centred while it fits; a taller screen scrolls from its top (auto margins, not align-items, so nothing is cut off).
          // The bottom strip fades out under the floating footer; the padding lets the last line scroll clear of it.
          className="absolute inset-0 flex flex-col items-center overflow-y-auto px-6 py-20 [mask-image:linear-gradient(to_bottom,black_calc(100%-64px),transparent_calc(100%-46px))] md:px-12"
        >
          <Screen wide={r.screen.kind === 'welcome' && !!r.doc.settings.event}>
            {(present) => (r.screen.kind === 'welcome' ? r.doc.settings.event ? <EventWelcome r={r} /> : <Welcome r={r} /> : r.current ? <BlockScreen block={r.current} r={r} active={present} /> : null)}
          </Screen>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

/** A screen that is leaving takes no clicks, focus or keyboard shortcuts. */
function Screen({ children, wide = false }: { children: (present: boolean) => ReactNode; wide?: boolean }) {
  const present = useIsPresent();
  return (
    <div className={cn('my-auto w-full', wide ? 'max-w-[920px]' : 'max-w-[640px]')} inert={!present}>
      {children(present)}
    </div>
  );
}

function Welcome({ r }: { r: Respondent }) {
  const w = r.doc.welcome!;
  return (
    <div className="space-y-6">
      {r.doc.theme.coverImageUrl && <img src={r.doc.theme.coverImageUrl} alt="" className="h-[clamp(88px,24svh,220px)] w-full rounded-[var(--form-radius)] object-cover" />}
      <MidnightChip r={r} />
      <h1 className="text-[32px] leading-tight font-title tracking-tight text-balance md:text-[40px]">{w.title || r.doc.title}</h1>
      <EventLine r={r} />
      {w.description && <p className="text-lg whitespace-pre-line opacity-70 md:text-xl">{w.description}</p>}
      {r.resumable ? (
        <ResumeCard r={r} />
      ) : (
        <div className="flex items-center gap-3 pt-2">
          <FormButton onClick={r.start}>{w.buttonLabel}</FormButton>
          <EnterHint />
        </div>
      )}
      <SpotsLine r={r} />
      <TimeAndPrivacy r={r} />
    </div>
  );
}

/**
 * An event's first screen: the cover on the left; the name, when and
 * where on the right, then a Registration card that says what people prove (and what stays
 * theirs) before the one button.
 */
function EventWelcome({ r }: { r: Respondent }) {
  const w = r.doc.welcome!;
  const event = r.doc.settings.event!;
  const cover = r.doc.theme.coverImageUrl;
  const checks = checksOf(r.doc);
  const tz = event.timeZone;
  const start = new Date(event.startsAt * 1000);
  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,300px)_minmax(0,1fr)] md:gap-10">
      <div className="space-y-4">
        {cover && <img src={cover} alt="" className="aspect-[2/1] w-full rounded-[calc(var(--form-radius)*1.6)] object-cover shadow-lg md:aspect-square" />}
        <div className="hidden md:block">
          <MidnightChip r={r} />
        </div>
      </div>
      <div className="min-w-0 space-y-5">
        <div className="md:hidden">
          <MidnightChip r={r} />
        </div>
        <h1 className="text-[32px] leading-[1.08] font-title tracking-tight text-balance md:text-[44px]">{w.title || r.doc.title}</h1>
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="flex w-11 shrink-0 flex-col items-center overflow-hidden rounded-[calc(var(--form-radius)*0.8)] border border-current/15 text-center">
              <span className="w-full bg-current/[0.06] py-0.5 text-[10px] font-semibold tracking-wide uppercase opacity-70">{start.toLocaleString(undefined, { timeZone: tz, month: 'short' })}</span>
              <span className="py-0.5 text-base font-semibold">{start.toLocaleString(undefined, { timeZone: tz, day: 'numeric' })}</span>
            </span>
            <span className="text-[15px] leading-snug">{eventWhen(event)}</span>
          </div>
          {event.place && (
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[calc(var(--form-radius)*0.8)] border border-current/15">
                <MapPinIcon className="size-4 opacity-60" />
              </span>
              {mapsUrl(event.place) ? (
                <a href={mapsUrl(event.place)!} target="_blank" rel="noreferrer" className="text-[15px] font-medium underline decoration-current/30 underline-offset-4 hover:decoration-current">
                  {event.place}
                </a>
              ) : (
                <span className="text-[15px] font-medium">{event.place}</span>
              )}
            </div>
          )}
        </div>
        {w.description && <p className="text-base whitespace-pre-line opacity-70 md:text-[17px]">{w.description}</p>}

        <section aria-label="Registration" className="overflow-hidden rounded-[calc(var(--form-radius)*1.4)] border border-current/15">
          <p className="border-b border-current/10 bg-current/[0.04] px-4 py-2 text-sm font-medium opacity-80">Registration</p>
          <div className="space-y-4 p-4">
            {checks.length > 0 && (
              <ul className="space-y-2.5" aria-label="What you prove">
                {checks.map((c, i) => {
                  const copy = checkCopy(c);
                  return (
                    <li key={i} className="flex items-start gap-2.5 text-sm">
                      <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-[var(--form-midnight)]" />
                      <span>
                        <span className="font-medium">{copy.shared}</span>
                        <span className="block opacity-60">Proven on your device. Never shared: {copy.kept.toLowerCase()}.</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
            <SpotsLine r={r} />
            {r.resumable ? (
              <ResumeCard r={r} />
            ) : (
              <FormButton onClick={r.start} className="w-full justify-center">
                {w.buttonLabel}
              </FormButton>
            )}
            {r.doc.settings.tickets && (
              <p className="flex items-center gap-2 text-sm opacity-70">
                <TicketIcon className="size-4 shrink-0" />
                {r.doc.settings.draw ? 'Winners get a ticket for the door' : 'You get a ticket for the door'}
                {r.doc.settings.guests ? (r.doc.settings.guests === 1 ? ', for you and a guest' : `, for you and up to ${r.doc.settings.guests} guests`) : ''}
              </p>
            )}
          </div>
        </section>
        <div className="flex flex-wrap items-center gap-3">
          <AddToCalendar size="sm" entry={{ title: r.doc.title, event, url: `${window.location.origin}/f/${r.form.slug}`, note: 'Get your spot:' }} />
          <TimeAndPrivacy r={r} />
        </div>
      </div>
    </div>
  );
}

/** Before the first question: this form runs on Midnight, and how many have entered. Opens the public entries. */
function MidnightChip({ r }: { r: Respondent }) {
  const { slug, entered } = r.form;
  const body = (
    <>
      <MidnightMark className="size-4 text-[var(--form-midnight)]" title="" aria-hidden />
      Protected by Midnight
      {entered !== undefined && r.mode !== 'preview' && <span className="opacity-60">· {entered.toLocaleString()} entered</span>}
    </>
  );
  const className = 'inline-flex w-fit items-center gap-2 rounded-full border border-current/15 px-3 py-1.5 text-xs font-medium';
  if (r.mode === 'preview') return <p className={className}>{body}</p>;
  return (
    <Link
      to="/f/$slug/entries"
      params={{ slug }}
      target={window.self !== window.top ? '_blank' : undefined}
      className={cn(className, 'transition-colors hover:bg-current/[0.05]')}
    >
      {body}
      <ChevronRightIcon className="-mr-1 size-3.5 opacity-50" />
    </Link>
  );
}

/** Answers this browser kept from an earlier visit: carry on, or start again. */
function ResumeCard({ r }: { r: Respondent }) {
  const p = r.resumable!;
  const count = Object.keys(p.answers).length;
  return (
    <div className="space-y-3 rounded-[var(--form-radius)] border border-current/15 p-4">
      <p className="font-medium">Continue where you left off?</p>
      <p className="text-sm opacity-70">
        You answered {count} {count === 1 ? 'question' : 'questions'} on {new Date(p.savedAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}. Your answers were kept in this
        browser only.
      </p>
      <div className="flex flex-wrap items-center gap-3 pt-1">
        <FormButton onClick={r.continueProgress}>Continue</FormButton>
        <button type="button" onClick={r.startAfresh} className="text-sm underline-offset-4 opacity-70 hover:underline hover:opacity-100">
          Start again
        </button>
      </div>
    </div>
  );
}

/** The event the form lets people into: when, where, and that a ticket comes with the spot. */
/** The event's when and where, with "Add to calendar". After answering, the calendar entry points at the receipt instead (`entered`). */
function EventLine({ r, entered }: { r: Respondent; entered?: { receiptId?: string } }) {
  const { event, tickets } = r.doc.settings;
  if (!event) return null;
  const origin = window.location.origin;
  const calendar = entered?.receiptId
    ? { url: `${origin}/r/${entered.receiptId}`, note: tickets ? 'Your ticket:' : 'Your receipt:' }
    : { url: `${origin}/f/${r.form.slug}`, note: entered ? 'The form:' : 'Get your spot:' };
  return (
    <ul className="space-y-1.5 text-base">
      <li className="flex items-center gap-2.5">
        <CalendarDaysIcon className="size-4 shrink-0 opacity-60" />
        {eventWhen(event)}
      </li>
      {event.place && (
        <li className="flex items-start gap-2.5">
          <MapPinIcon className="mt-1 size-4 shrink-0 opacity-60" />
          {mapsUrl(event.place) ? (
            <a href={mapsUrl(event.place)!} target="_blank" rel="noreferrer" className="underline decoration-current/30 underline-offset-4 hover:decoration-current">
              {event.place}
            </a>
          ) : (
            event.place
          )}
        </li>
      )}
      {tickets && !entered && (
        <li className="flex items-center gap-2.5">
          <TicketIcon className="size-4 shrink-0 opacity-60" />
          {r.doc.settings.draw ? 'Winners get a ticket for the door' : 'You get a ticket for the door'}
          {r.doc.settings.guests ? (r.doc.settings.guests === 1 ? ', for you and a guest' : `, for you and up to ${r.doc.settings.guests} guests`) : ''}
        </li>
      )}
      <li className="pt-1">
        <AddToCalendar size="sm" entry={{ title: r.doc.title, event, ...calendar }} />
      </li>
    </ul>
  );
}

/** For limited spots: how many are left (with a bar), or how and when the winners are drawn. */
function SpotsLine({ r }: { r: Respondent }) {
  const { draw, spots } = r.form;
  if (!draw && !spots) return null;
  if (draw)
    return (
      <div className="rounded-[var(--form-radius)] bg-current/[0.05] px-4 py-3 text-sm">
        <span className="font-medium">
          {draw.winnerCount.toLocaleString()} {draw.winnerCount === 1 ? 'spot' : 'spots'}, drawn fairly.
        </span>{' '}
        <span className="opacity-70">
          Midnight’s first block after {new Date(draw.drawAt * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} picks the winners. One entry each.
        </span>
        {r.mode !== 'preview' && (
          <AddToCalendar
            size="sm"
            className="mt-2 block"
            entry={{ title: `${r.doc.title}: winners drawn`, event: { startsAt: draw.drawAt, endsAt: draw.drawAt + 900, timeZone: r.doc.settings.event?.timeZone }, url: `${window.location.origin}/f/${r.form.slug}/entries`, note: 'See the winners:' }}
          />
        )}
      </div>
    );
  const left = Math.max(0, spots!.limit - spots!.taken);
  return (
    <div className="space-y-2 rounded-[var(--form-radius)] bg-current/[0.05] px-4 py-3 text-sm">
      <p className="flex items-baseline justify-between gap-3">
        <span className="font-medium tabular-nums">
          {left.toLocaleString()} of {spots!.limit.toLocaleString()} spots left
        </span>
        <span className="text-xs opacity-60">First come, one each</span>
      </p>
      <div className="h-1 overflow-hidden rounded-full bg-current/10" role="progressbar" aria-label="Spots taken" aria-valuemin={0} aria-valuemax={spots!.limit} aria-valuenow={spots!.taken}>
        <div className="h-full bg-[var(--form-accent)]" style={{ width: `${Math.min(100, (spots!.taken / spots!.limit) * 100)}%` }} />
      </div>
    </div>
  );
}

/** Before starting: how long it takes and what stays private. */
function TimeAndPrivacy({ r }: { r: Respondent }) {
  const questions = r.doc.blocks.filter((b) => b.type !== 'statement').length;
  // About 10 seconds a question and a minute a check, rounded up.
  const minutes = Math.max(1, Math.ceil((questions * 10 + r.form.checks.length * 60) / 60));
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-sm opacity-60">
      <span className="inline-flex items-center gap-1.5">
        <ClockIcon className="size-4" />
        Takes {minutes} minute{minutes === 1 ? '' : 's'}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <LockIcon className="size-4" />
        Only the form’s team can read your answers
      </span>
    </div>
  );
}

function EnterHint({ label = 'press Enter' }: { label?: string }) {
  return (
    <span className="hidden items-center gap-1 text-xs opacity-60 sm:inline-flex">
      {label} <CornerDownLeftIcon className="size-3.5" />
    </span>
  );
}

function Media({ url }: { url: string }) {
  return /\.(mp4|webm)(\?|$)/i.test(url) ? (
    <video src={url} controls className="max-h-72 w-full rounded-[var(--form-radius)] object-cover" />
  ) : (
    <img src={url} alt="" className="max-h-72 rounded-[var(--form-radius)] object-cover" />
  );
}

function BlockScreen({ block, r, active, single = false }: { block: Block; r: Respondent; active: boolean; single?: boolean }) {
  const n = r.numbers.get(block.id);
  const required = 'required' in block && block.required;
  const showProblem = r.problem && r.current?.id === block.id;
  const okLabel = r.isLast ? r.doc.settings.strings.submit : block.type === 'statement' ? block.buttonLabel || 'Continue' : r.doc.settings.strings.next;
  const verified = block.type === 'verification' && r.checks.passed.has(block.check.kind);

  if (r.resumable && !r.doc.welcome?.enabled && block.id === r.doc.blocks[0]?.id) return <ResumeCard r={r} />;
  return (
    <div className="flex items-start gap-3" id={`block-${block.id}`}>
      {n !== undefined && (
        <span className="mt-[7px] flex shrink-0 items-center gap-1 text-sm text-[var(--form-accent)] tabular-nums md:mt-[9px]" aria-hidden>
          {n}
          {block.type === 'verification' ? <ShieldCheckIcon className="size-3.5" /> : <ArrowRightIcon className="size-3.5" />}
        </span>
      )}
      <div className="min-w-0 flex-1 space-y-2">
        <h2 className="text-[22px] leading-snug font-title tracking-tight text-balance md:text-[26px]">
          {block.title}
          {required && <span className="text-[var(--form-accent)]"> *</span>}
        </h2>
        {block.description && <p className="text-[17px] whitespace-pre-line opacity-70">{block.description}</p>}
        {'mediaUrl' in block && block.mediaUrl && (
          <div className="pt-3">
            <Media url={block.mediaUrl} />
          </div>
        )}
        <div className="pt-5">
          {block.type === 'verification' ? (
            <VerificationStep block={block} r={r} active={active} />
          ) : block.type === 'statement' ? null : (
            <AnswerInput
              block={block}
              value={r.answers[block.id]}
              onChange={(v) => r.setAnswer(block.id, v)}
              active={active}
              onPicked={single ? undefined : r.next}
              strings={r.doc.settings.strings}
              other={r.other[block.id]}
              onOther={(t) => r.setOther(block.id, t)}
              file={r.files[block.id]}
              onFile={(f) => r.setFile(block.id, f)}
            />
          )}
        </div>
        <AnimatePresence>
          {showProblem && (
            <motion.p
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="inline-flex items-center gap-2 rounded-[calc(var(--form-radius)*0.6)] bg-[#cb2a2f]/10 px-2.5 py-1 text-sm text-[#cb2a2f]"
            >
              {r.problem}
            </motion.p>
          )}
        </AnimatePresence>
        {!single && (block.type !== 'verification' || verified || r.mode === 'preview') && (
          <div className="flex items-center gap-3 pt-5">
            <FormButton onClick={r.next} busy={!!r.sending}>
              {okLabel}
              {!r.isLast && block.type !== 'statement' && <CheckIcon className="size-4" />}
            </FormButton>
            <EnterHint />
          </div>
        )}
      </div>
    </div>
  );
}

// --- Single page ----------------------------------------------------------------

function SinglePage({ r }: { r: Respondent }) {
  return (
    <div className="mx-auto w-full max-w-[640px] space-y-16 px-6 py-16 md:py-24">
      {r.doc.welcome?.enabled && (
        <div className="space-y-4">
          <h1 className="text-[32px] leading-tight font-title tracking-tight text-balance md:text-[40px]">{r.doc.welcome.title || r.doc.title}</h1>
          {r.doc.welcome.description && <p className="text-lg whitespace-pre-line opacity-70">{r.doc.welcome.description}</p>}
          <TimeAndPrivacy r={r} />
        </div>
      )}
      {r.path.map((id) => {
        const block = r.doc.blocks.find((b) => b.id === id)!;
        return (
          <section key={id} onFocusCapture={() => r.current?.id !== id && r.goTo(id)}>
            <BlockScreen block={block} r={r} active={false} single />
          </section>
        );
      })}
      <div className="flex items-center gap-3">
        <FormButton onClick={r.submitAll} busy={!!r.sending}>
          {r.doc.settings.strings.submit}
        </FormButton>
      </div>
    </div>
  );
}

// --- Footer ---------------------------------------------------------------------

function Footer({ r, single, clock }: { r: Respondent; single: boolean; clock: ReturnType<typeof useProofClock> }) {
  const showNav = !single && !r.blocker && r.screen.kind === 'block' && r.doc.settings.allowBack;
  return (
    <footer className="pointer-events-none absolute inset-x-0 bottom-0 z-10 flex items-end justify-between gap-3 p-4 md:p-6">
      {r.mode === 'live' && !r.blocker && r.screen.kind === 'block' ? (
        <ProofPill stage={r.proofStage} clock={clock} />
      ) : (
        <a
          href="/"
          target="_blank"
          rel="noreferrer"
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-[var(--form-radius)] bg-[var(--form-bg)]/80 px-2.5 py-1.5 text-xs opacity-60 backdrop-blur transition-opacity hover:opacity-100"
        >
          <MidnightMark className="size-3.5 text-[var(--form-midnight)]" title="" aria-hidden />
          <span className="whitespace-nowrap">
            <span className="hidden sm:inline">Sealed in your browser, recorded on Midnight</span>
            <span className="sm:hidden">Recorded on Midnight</span> ·
          </span>
          <MitomeMark className="size-3.5 shrink-0" /> Mitome
        </a>
      )}
      {showNav && (
        <div className="pointer-events-auto flex overflow-hidden rounded-[var(--form-radius)] bg-[var(--form-accent)] text-[var(--form-button-text)]">
          <button
            type="button"
            aria-label="Previous question"
            disabled={!r.canGoBack}
            onClick={r.back}
            className="flex size-9 items-center justify-center hover:opacity-80 disabled:opacity-40"
          >
            <ChevronUpIcon className="size-5" />
          </button>
          <span className="w-px bg-[var(--form-button-text)]/25" />
          <button type="button" aria-label="Next question" onClick={r.next} disabled={r.busy} className="flex size-9 items-center justify-center hover:opacity-80 disabled:opacity-40">
            <ChevronDownIcon className="size-5" />
          </button>
        </div>
      )}
    </footer>
  );
}

/**
 * The zero-knowledge proof, in plain sight: it is made in this browser while the person
 * answers, so Submit is instant. The pill shows it starting, working (with a clock) and ready.
 */
function ProofPill({ stage, clock }: { stage: Respondent['proofStage']; clock: ReturnType<typeof useProofClock> }) {
  const working = clock.running !== null;
  const ready = stage === 'ready';
  return (
    <p
      role="status"
      aria-live="polite"
      title="A zero-knowledge proof shows you passed the form’s checks without revealing your answers. It is made here, on your device, then checked on Midnight."
      className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-current/10 bg-[var(--form-bg)]/85 px-3 py-1.5 text-xs backdrop-blur"
    >
      {ready ? (
        <CheckIcon className="size-3.5 text-[var(--form-midnight)]" strokeWidth={2.5} />
      ) : (
        <span aria-hidden className="size-3 animate-spin rounded-full border-[1.5px] border-[var(--form-midnight)] border-r-transparent" />
      )}
      <MidnightMark className="size-3.5 text-[var(--form-midnight)]" title="" aria-hidden />
      <span className="whitespace-nowrap">
        {ready ? (
          <>
            <span className="font-medium">Proof ready</span>
            <span className="opacity-60">{clock.took !== null ? ` · made on this device in ${seconds(clock.took)}` : ' · made on this device'}</span>
          </>
        ) : working ? (
          <>
            <span className="font-medium">Making your zero-knowledge proof</span>
            <span className="opacity-60 tabular-nums"> · {seconds(clock.running!)}</span>
          </>
        ) : (
          <span className="opacity-70">Getting the private prover ready · the first time takes about a minute</span>
        )}
      </span>
    </p>
  );
}

// --- The sealing moment ------------------------------------------------------------

const SEAL_STEPS: { key: string; label: string; stages: string[] }[] = [
  { key: 'ready', label: 'Getting ready', stages: ['loading'] },
  {
    key: 'check',
    label: 'Checking your answer against the form’s rules',
    stages: ['building'],
  },
  { key: 'proof', label: 'Making your private proof', stages: ['proving'] },
  {
    key: 'seal',
    label: 'Locking the proof to your answer',
    stages: ['sealing', 'ready'],
  },
  { key: 'send', label: 'Encrypting it for the form’s team and sending it to Midnight', stages: ['sending'] },
];

/** How long one step may run before the overlay offers a way out. The first is a download on a first visit. */
const SLOW_STEP_MS: Record<string, number> = { ready: 75_000, check: 45_000, proof: 90_000, seal: 45_000, send: 45_000 };

/** Milliseconds since `key` last changed, counted twice a second. */
function useElapsed(key: unknown) {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const from = performance.now();
    setMs(0);
    const t = setInterval(() => setMs(performance.now() - from), 500);
    return () => clearInterval(t);
  }, [key]);
  return ms;
}

function SealingMoment({ r, proofMs, onRetry }: { r: Respondent; proofMs: number | null; onRetry: () => void }) {
  const stage = r.sending?.stage ?? 'loading';
  const at = SEAL_STEPS.findIndex((s) => s.stages.includes(stage));
  const error = r.sending?.error;
  const step = SEAL_STEPS[at]?.key ?? 'ready';
  const waited = useElapsed(error ? 'error' : step);
  // What the running step is doing, in the person's words, with a clock so a slow phone is seen to work.
  const detail = error
    ? null
    : step === 'ready'
      ? waited > 2_000
        ? `Loading the prover that runs on your device. The first time takes about a minute · ${Math.round(waited / 1000)} s`
        : null
      : step === 'proof' && proofMs !== null
        ? `On your device · ${seconds(proofMs)}`
        : null;
  const slow = !error && waited > (SLOW_STEP_MS[step] ?? 45_000);
  const hasFiles = Object.values(r.files).some(Boolean);
  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="absolute inset-0 z-30 flex items-center justify-center bg-[var(--form-bg)]/85 p-6 backdrop-blur-sm"
      role="status"
      aria-live="polite"
    >
      <motion.div
        initial={{ y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        className="w-full max-w-sm space-y-5 rounded-[calc(var(--form-radius)*1.5)] border border-current/10 bg-[var(--form-bg)] p-6 shadow-xl"
      >
        <div className="space-y-1">
          <p className="text-lg font-medium">{error ? 'Your answer wasn’t sent' : 'Sealing your answer'}</p>
          <p className="text-sm opacity-60">{error ?? 'This happens on your device, so nobody else sees your answers.'}</p>
        </div>
        <ol className="space-y-3">
          {SEAL_STEPS.map((s, i) => {
            const done = i < at;
            const active = i === at;
            return (
              <li key={s.key} className={cn('flex items-start gap-3 text-sm transition-opacity', !done && !active && 'opacity-40')}>
                <span className="flex size-5 shrink-0 items-center justify-center">
                  {done ? (
                    <CheckIcon className="size-4 text-[var(--form-midnight)]" strokeWidth={2.5} />
                  ) : active && !error ? (
                    <span className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />
                  ) : active && error ? (
                    <XIcon className="size-4 text-[#cb2a2f]" />
                  ) : (
                    <span className="size-1.5 rounded-full bg-current" />
                  )}
                </span>
                <span className="min-w-0">
                  <span className={cn('block', active && 'font-medium')}>{s.label}</span>
                  {active && detail && <span className="block text-xs opacity-60 tabular-nums">{detail}</span>}
                </span>
              </li>
            );
          })}
        </ol>
        {slow && (
          <div className="space-y-3 border-t border-current/10 pt-4">
            <p className="text-sm opacity-70">
              This is taking longer than usual. Your answers are kept in this browser, so you can reload and carry on{hasFiles ? ' (files need choosing again)' : ''}.
            </p>
            <FormButton variant="outline" onClick={() => window.location.reload()}>
              Reload and continue
            </FormButton>
          </div>
        )}
        {error && (
          <div className="flex gap-2">
            <FormButton onClick={onRetry}>Try again</FormButton>
            <FormButton variant="outline" onClick={r.retrySend}>
              Back to the form
            </FormButton>
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

// --- Endings ----------------------------------------------------------------------

const STATUS_TEXT: Record<ReceiptStatus | 'stuck', string> = {
  sponsoring: 'Recording on Midnight…',
  submitted: 'Recording on Midnight…',
  rebuild: 'Recording on Midnight…',
  recorded: 'Recorded on Midnight',
  rejected: 'The network refused this answer',
  stuck: 'This browser can’t finish recording this answer',
};

/** Only web links leave the form (the schema allows nothing else; checked again here). */
const isWebUrl = (url: string) => {
  try {
    return ['https:', 'http:'].includes(new URL(url).protocol);
  } catch {
    return false;
  }
};

function EndingScreen({ r, embedded, proofMs }: { r: Respondent; embedded: boolean; proofMs: number | null }) {
  const ending = (r.doc.endings.find((e) => e.id === (r.screen as { id: string }).id) ?? r.doc.endings[0]!) as Ending;
  const status = r.receipt?.status;

  // Redirect endings leave once the network has the answer. In an embed, the
  // host page navigates itself (a frame can't move its parent to another site).
  useEffect(() => {
    if (ending.type !== 'redirect' || r.mode === 'preview' || !isWebUrl(ending.url)) return;
    if (status !== 'submitted' && status !== 'recorded') return;
    const t = setTimeout(() => (embedded ? postToHost({ type: 'mitome:redirect', slug: r.form.slug, url: ending.url }) : window.location.assign(ending.url)), 600);
    return () => clearTimeout(t);
  }, [ending, status, r.mode, r.form.slug, embedded]);

  return (
    <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }} className="space-y-8">
      {ending.type === 'thank_you' ? (
        <div className="space-y-4">
          <SealStamp recorded={status === 'recorded' || r.mode === 'preview'} />
          <h1 className="text-[28px] leading-tight font-title tracking-tight text-balance md:text-[34px]">{ending.title}</h1>
          {ending.description && <p className="text-lg whitespace-pre-line opacity-70">{ending.description}</p>}
          {r.mode !== 'preview' && (
            <div className="flex flex-wrap items-center gap-2">
              {r.doc.settings.event && (
                <AddToCalendar
              entry={{
                title: r.doc.title,
                event: r.doc.settings.event,
                // The receipt is where the ticket and the result of a draw live.
                url: r.receipt ? `${window.location.origin}/r/${r.receipt.id}` : `${window.location.origin}/f/${r.form.slug}`,
                note: r.doc.settings.tickets ? 'Your ticket and receipt:' : 'Your receipt:',
              }}
            />
              )}
              {r.receipt && (r.doc.settings.event || r.doc.settings.draw) && (
                <RemindMe receiptId={r.receipt.id} label={r.doc.settings.event ? 'Remind me' : 'Tell me when it’s drawn'} />
              )}
              <ShareButton url={`${window.location.origin}/f/${r.form.slug}`} title={r.doc.title} text="I just entered. Here’s the link." label="Share this form" />
            </div>
          )}
          {r.doc.settings.contact && <ContactOrganiser contact={r.doc.settings.contact} />}
        </div>
      ) : (
        <div className="space-y-2">
          <h1 className="text-2xl font-title tracking-tight">Thanks, your answer is in.</h1>
          {isWebUrl(ending.url) && <p className="opacity-70">Taking you to {new URL(ending.url).hostname} in a moment…</p>}
        </div>
      )}
      {r.mode === 'preview' ? (
        <p className="text-sm opacity-60">Preview: answers aren’t sent from here.</p>
      ) : (
        r.receipt && <ReceiptCard r={r} receiptId={r.receipt.id} status={status ?? 'sponsoring'} proofMs={proofMs} />
      )}
    </motion.div>
  );
}

/**
 * The seal moment: while the entry is being recorded a quiet dashed ring turns;
 * when Midnight records it, the seal is stamped on (a short spring; a fade
 * under reduced motion). Vermilion here means one thing: recorded.
 */
function SealStamp({ recorded }: { recorded: boolean }) {
  const reduce = useReducedMotion();
  return (
    <div className="relative size-16" role="img" aria-label={recorded ? 'Recorded on Midnight' : 'Recording on Midnight'}>
      {!recorded && <span aria-hidden className="absolute inset-1 animate-[spin_8s_linear_infinite] rounded-full border-2 border-dashed border-current/20 motion-reduce:animate-none" />}
      <AnimatePresence>
        {recorded && (
          <motion.div
            aria-hidden
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 1.8, rotate: -14 }}
            animate={reduce ? { opacity: 1 } : { opacity: 1, scale: 1, rotate: -4 }}
            transition={reduce ? { duration: 0.2 } : { type: 'spring', stiffness: 560, damping: 24, mass: 0.8 }}
            className="absolute inset-0 text-[var(--form-seal)]"
          >
            <Seal className="size-16" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/** The receipt, and deleting the answer, right here: inside an embed this frame is the only place holding the answer key. */
function ReceiptCard({ r, receiptId, status, proofMs }: { r: Respondent; receiptId: string; status: ReceiptStatus | 'stuck'; proofMs: number | null }) {
  const net = networkOf(r.form.network);
  const explorer = net.explorer?.(r.form.contractAddress);
  const [confirming, setConfirming] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const remove = async () => {
    setBusy(true);
    setError(undefined);
    try {
      await deleteMyAnswer(receiptId, r.form.contractAddress);
      setDeleted(true);
      setConfirming(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t delete it. Try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="max-w-md space-y-3 rounded-[var(--form-radius)] border border-current/15 p-4">
      <p className="flex items-center gap-2 text-sm font-medium">
        {status === 'recorded' ? (
          <CheckIcon className="size-4 text-[var(--form-midnight)]" strokeWidth={2.5} />
        ) : status === 'rejected' || status === 'stuck' ? (
          <XIcon className="size-4 text-[#cb2a2f]" />
        ) : (
          <span className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent opacity-70" />
        )}
        {STATUS_TEXT[status]}
      </p>
      <p className="text-sm opacity-60">
        {deleted ? 'Your answer is deleted. Midnight keeps the receipt that an answer was counted.' : 'Your receipt proves your answer was counted, without saying who you are.'}
      </p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 border-t border-current/10 pt-3 text-sm">
        <dt className="opacity-60">Proof</dt>
        <dd>Made on this device{proofMs !== null ? ` in ${seconds(proofMs)}` : ''}</dd>
        <dt className="opacity-60">Checked by</dt>
        <dd className="flex min-w-0 items-center gap-1.5">
          <MidnightMark className="size-3.5 shrink-0 text-[var(--form-midnight)]" title="" aria-hidden />
          {explorer ? (
            <a href={explorer} target="_blank" rel="noreferrer" className="inline-flex min-w-0 items-center gap-1 underline decoration-current/30 underline-offset-4 hover:decoration-current">
              <span className="truncate">This form’s contract on {net.label}</span>
              <ArrowUpRightIcon className="size-3.5 shrink-0" />
            </a>
          ) : (
            <span className="truncate">This form’s contract on {net.label}</span>
          )}
        </dd>
        <dt className="opacity-60">Fee</dt>
        <dd>Paid by Mitome, so you need no wallet</dd>
      </dl>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <Link to="/r/$id" params={{ id: receiptId }} target="_blank" className="font-medium underline-offset-4 hover:underline">
          View receipt
        </Link>
        {status === 'recorded' && !deleted && !confirming && (
          <button type="button" onClick={() => setConfirming(true)} className="underline-offset-4 opacity-70 hover:underline hover:opacity-100">
            Delete my answer
          </button>
        )}
      </div>
      {confirming && (
        <div className="space-y-2 border-t border-current/10 pt-3 text-sm">
          <p className="opacity-80">The form’s team won’t be able to read it any more. This can’t be undone, and you can’t answer this form again.</p>
          <div className="flex gap-2">
            <FormButton onClick={() => void remove()} busy={busy} className="h-9 bg-[#cb2a2f] px-3 text-white">
              Delete for good
            </FormButton>
            <FormButton variant="outline" onClick={() => setConfirming(false)} className="h-9 px-3">
              Keep it
            </FormButton>
          </div>
          {error && <p className="text-[#cb2a2f]">{error}</p>}
        </div>
      )}
    </div>
  );
}

// --- When this person can't answer -------------------------------------------------

function BlockerScreen({ blocker, r }: { blocker: Blocker; r: Respondent }) {
  const s = r.doc.settings;
  const content: Record<Blocker['kind'], { icon: ReactNode; title: string; text: string }> = {
    answered: {
      icon: <CheckIcon className="size-5" />,
      title: 'You’ve already answered this form',
      text: r.form.needsPass
        ? 'Each person can answer once. Your answer is sealed and only the form’s team can read it.'
        : 'This browser has already sent an answer. It is sealed and only the form’s team can read it.',
    },
    paused: {
      icon: <PauseIcon className="size-5" />,
      title: 'This form is paused',
      text: 'It isn’t taking answers right now. Try again later.',
    },
    closed: {
      icon: <LockIcon className="size-5" />,
      title: 'This form is closed',
      text: s.closedMessage,
    },
    not_open: {
      icon: <ClockIcon className="size-5" />,
      title: 'This form isn’t open yet',
      text: blocker.kind === 'not_open' ? `It opens ${new Date(blocker.opensAt * 1000).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })}.` : '',
    },
    full: {
      icon: <CheckIcon className="size-5" />,
      title: 'This form is full',
      text: s.fullMessage,
    },
    unsupported: {
      icon: <XIcon className="size-5" />,
      title: 'This browser can’t answer this form',
      text: 'Open the link in a recent Chrome, Safari, Firefox or Edge.',
    },
  };
  const c = content[blocker.kind];
  return (
    <div className="space-y-4">
      <span className="flex size-11 items-center justify-center rounded-full bg-current/[0.08]">{c.icon}</span>
      <h1 className="text-[28px] leading-tight font-title tracking-tight text-balance">{c.title}</h1>
      <p className="text-lg opacity-70">{c.text}</p>
      {blocker.kind === 'not_open' && r.mode !== 'preview' && (
        <AddToCalendar
          entry={{ title: `${r.doc.title} opens`, event: { startsAt: blocker.opensAt, endsAt: blocker.opensAt + 1800, timeZone: s.event?.timeZone }, url: `${window.location.origin}/f/${r.form.slug}`, note: 'Answer here:' }}
        />
      )}
      {blocker.kind === 'answered' && s.event && r.mode !== 'preview' && (
        <div className="rounded-[var(--form-radius)] bg-current/[0.05] px-4 py-3.5">
          <EventLine r={r} entered={{ receiptId: blocker.receiptId }} />
        </div>
      )}
      {blocker.kind === 'answered' && blocker.receiptId && (
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Link to="/r/$id" params={{ id: blocker.receiptId }} className="inline-flex font-medium underline-offset-4 hover:underline">
            {s.tickets ? 'See your receipt and ticket' : 'See your receipt'}
          </Link>
          {/* Every entry this browser made, not only this form's. */}
          {r.mode !== 'preview' && (
            <Link to="/my-entries" target={window.self !== window.top ? '_blank' : undefined} className="inline-flex opacity-70 underline-offset-4 hover:underline hover:opacity-100">
              All your entries
            </Link>
          )}
        </div>
      )}
      {(blocker.kind === 'full' || blocker.kind === 'closed') && r.mode !== 'preview' && (
        <Link
          to="/f/$slug/entries"
          params={{ slug: r.form.slug }}
          target={window.self !== window.top ? '_blank' : undefined}
          className="inline-flex items-center gap-2 font-medium underline-offset-4 hover:underline"
        >
          <MidnightMark className="size-4 text-[var(--form-midnight)]" title="" aria-hidden />
          See the entries on Midnight
        </Link>
      )}
    </div>
  );
}

/**
 * "Published by acme.xyz": the form's workspace proved it controls the domain
 * with a DNS record, which Mitome re-checks daily.
 */
function OwnerBadge({ owner, contractAddress, network }: { owner: { domain: string; verifiedAt: string }; contractAddress: string; network: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="absolute top-0 right-0 z-20 p-4 md:p-6">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-full border border-current/15 bg-[var(--form-bg)]/80 px-3 py-1.5 text-xs backdrop-blur transition-colors hover:bg-current/[0.05]"
      >
        <BadgeCheckIcon className="size-4 text-[var(--form-midnight)]" />
        Published by <span className="font-medium">{owner.domain}</span>
      </button>
      {open && (
        <div role="dialog" aria-label={`About ${owner.domain}`} className="absolute right-4 mt-2 w-72 space-y-3 rounded-[var(--form-radius)] border border-current/15 bg-[var(--form-bg)] p-4 text-sm shadow-xl md:right-6">
          <p className="flex items-center gap-2 font-medium">
            <BadgeCheckIcon className="size-4 text-[var(--form-midnight)]" />
            {owner.domain}
          </p>
          <p className="opacity-70">
            The people behind {owner.domain} proved they run this form with a DNS record, checked by Mitome since{' '}
            {new Date(owner.verifiedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}.
          </p>
          <dl className="space-y-1 border-t border-current/10 pt-3 text-xs">
            <dt className="opacity-60">Form contract on {networkOf(network).label}</dt>
            <dd className="font-mono break-all">{contractAddress}</dd>
            {networkOf(network).explorer && (
              <dd>
                <a className="underline underline-offset-4 opacity-70 hover:opacity-100" href={networkOf(network).explorer!(contractAddress)} target="_blank" rel="noreferrer">
                  See it on a Midnight explorer
                </a>
              </dd>
            )}
          </dl>
        </div>
      )}
    </div>
  );
}
