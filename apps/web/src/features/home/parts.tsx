// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Home's building blocks: steps ticked
// from real state, never from clicks; product cards that preview what each part
// of Mitome looks like; and what this workspace has on Midnight.
import { cloneElement, type ReactElement, type ReactNode } from 'react';
import { CheckIcon, ChevronRightIcon } from 'lucide-react';
import { Seal } from '@mitome/ui/components/seal';
import { cn } from '@mitome/ui/lib/utils';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';

/** `target` is an empty link or button; the step's content goes inside it. */
export type Step = { id: string; title: string; description: string; done: boolean; target: ReactElement<{ className?: string; children?: ReactNode }> };

/** A small square mark before a label: the hanko for Mitome's own things, navy for Midnight. */
export function Marker({ tone = 'seal', className }: { tone?: 'seal' | 'midnight' | 'ink'; className?: string }) {
  return <span aria-hidden className={cn('inline-block size-2 shrink-0', tone === 'seal' ? 'bg-seal' : tone === 'midnight' ? 'bg-midnight' : 'bg-foreground', className)} />;
}

export function StepItem({ step, index, compact }: { step: Step; index: number; compact?: boolean }) {
  const body = (
    <>
      <span
        className={cn(
          'mt-px flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums',
          step.done ? 'bg-seal text-seal-foreground' : 'bg-background text-muted-foreground ring-1 ring-border-strong',
        )}
      >
        {step.done ? <CheckIcon className="size-3.5" strokeWidth={3} /> : index + 1}
      </span>
      <span className="min-w-0 space-y-0.5">
        <span className={cn('flex items-center gap-0.5 text-sm font-medium', step.done && 'text-muted-foreground line-through decoration-border-strong')}>
          {step.title}
          {!step.done && <ChevronRightIcon className="size-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5" />}
        </span>
        {!compact && <span className="block text-[13px] leading-snug text-muted-foreground">{step.description}</span>}
      </span>
    </>
  );
  const className = cn(
    'group -mx-2 flex w-[calc(100%+1rem)] items-start gap-3 rounded-lg px-2 py-2 text-left outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/40',
    !step.done && 'hover:bg-muted/70',
  );
  if (step.done)
    return (
      <div className={className}>
        <span className="sr-only">Done: </span>
        {body}
      </div>
    );
  return cloneElement(step.target, { className, children: body });
}

/** The chalk stage at the top of a product card, with a live-looking preview of that part of Mitome. */
export function PreviewStage({ children, example = true }: { children: ReactNode; example?: boolean }) {
  return (
    <div className="relative flex h-52 items-start justify-center overflow-hidden border-b bg-chalk px-6 pt-9">
      {/* Registration marks, like a seal pressed square to the page. */}
      <span aria-hidden className="absolute top-3 left-3 size-1.5 bg-border-strong" />
      <span aria-hidden className="absolute top-3 right-3 size-1.5 bg-border-strong" />
      {example && <span className="eyebrow absolute top-2.5 left-1/2 -translate-x-1/2 text-[10px] text-subtle-foreground">Example</span>}
      <div className="w-full max-w-[19rem] rounded-t-xl border border-b-0 bg-background p-4 text-left shadow-[0_-1px_0_rgb(0_0_0/0.02),0_12px_32px_-12px_rgb(0_0_0/0.18)]">{children}</div>
    </div>
  );
}

export function DrawPreview() {
  const entries = ['3fa1c2d0', '91be0c44', 'c07d58a2', '5e2b9f11'];
  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] font-medium">Ticket lottery</span>
        <span className="text-muted-foreground tabular-nums">312 entered · 20 winners</span>
      </div>
      <ul className="space-y-1.5 font-mono text-[11px]">
        {entries.map((e, i) => (
          <li key={e} className="flex items-center justify-between rounded-md bg-muted/70 px-2 py-1.5">
            {e}
            {i === 1 ? (
              <span className="flex items-center gap-1 font-sans text-seal">
                <Seal variant="solid" className="size-3.5" /> Won
              </span>
            ) : (
              <span className="text-subtle-foreground">#{(i + 1) * 37}</span>
            )}
          </li>
        ))}
      </ul>
      <p className="flex items-center gap-1.5 text-muted-foreground">
        <MidnightMark className="size-3.5 text-midnight" /> Drawn from Midnight block #9,445
      </p>
    </div>
  );
}

export function InboxPreview() {
  const rows = [
    { title: 'Ticket lottery', text: 'Please send both tickets to my work address…', id: '91be0c44', open: true },
    { title: 'Limited drop', text: 'Size 42, I’ll pick it up at the store.', id: '7a3c11e9', open: true },
    { title: 'Beta testers', text: 'Happy to test on iPhone and Android.', id: '0d4e8b27', open: false },
  ];
  return (
    <ul className="-mx-1 divide-y text-xs">
      {rows.map((r) => (
        <li key={r.id} className="flex gap-2.5 px-1 py-2">
          <span className="mt-1 size-1.5 shrink-0 rounded-full" style={{ background: r.open ? 'var(--seal)' : 'transparent' }} />
          <span className="min-w-0">
            <span className="block text-[12px] font-medium">{r.title}</span>
            <span className="block truncate text-muted-foreground">{r.text}</span>
            <span className="font-mono text-[10px] text-subtle-foreground">Winner {r.id}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AnnouncementPreview() {
  return (
    <div className="space-y-3 text-xs">
      <p className="eyebrow text-[10px]">Update from Northwind events</p>
      <p className="text-[13px] leading-snug">Tickets go out by email on Friday. Winners who haven’t claimed yet have until Sunday.</p>
      <p className="flex items-center gap-1.5 border-t pt-2.5 text-midnight">
        <MidnightMark className="size-3.5" />
        Signed by the organiser · checked on Midnight
      </p>
    </div>
  );
}

export function TicketPreview() {
  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center gap-3">
        <Seal className="size-9 shrink-0 -rotate-6 text-seal" title="" aria-hidden />
        <div className="min-w-0">
          <p className="text-[15px] leading-tight font-title text-seal">Let them in</p>
          <p className="text-muted-foreground">
            Entry <span className="font-mono text-foreground">91be0c44</span>, checked in at 19:04
          </p>
        </div>
      </div>
      <div className="flex items-center justify-between rounded-md bg-muted/70 px-2 py-1.5 tabular-nums">
        <span>Launch party</span>
        <span className="text-muted-foreground">142 / 200 in</span>
      </div>
      <p className="flex items-center gap-1.5 text-muted-foreground">
        <MidnightMark className="size-3.5 text-midnight" /> Ticket checked against Midnight
      </p>
    </div>
  );
}

/** One "Explore and set up" card: preview, what it is, its own steps, and a way in. */
export function ProductCard({ preview, title, description, steps, footer }: { preview: ReactNode; title: string; description: string; steps: Step[]; footer?: ReactNode }) {
  return (
    <article className="flex flex-col overflow-hidden rounded-xl border bg-card">
      {preview}
      <div className="space-y-1.5 px-5 pt-5">
        <h3 className="text-[17px] font-title tracking-tight">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="mt-3 flex-1 space-y-0.5 px-5 pb-3">
        {steps.map((s, i) => (
          <StepItem key={s.id} step={s} index={i} />
        ))}
      </div>
      {footer && <div className="flex items-center justify-between border-t px-5 py-3">{footer}</div>}
    </article>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1.5 py-1">
      <p className="eyebrow">{label}</p>
      <div className="text-[26px] leading-none font-title tracking-tight tabular-nums">{value}</div>
      {hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
