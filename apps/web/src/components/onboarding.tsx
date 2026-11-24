// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Sign-up and first-run setup: one card, the steps down the left so people
// always see where they are and what's left, the step itself on the right.
import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { CheckIcon, ClockIcon } from 'lucide-react';
import { MitomeLogo } from '@mitome/ui/components/mitome-mark';
import { Seal } from '@mitome/ui/components/seal';
import { Toaster } from '@mitome/ui/components/sonner';
import { cn } from '@mitome/ui/lib/utils';

export type OnboardingStepId = 'account' | 'workspace' | 'protect' | 'first-form' | 'save';
type Step = { id: OnboardingStepId; label: string };

export const ONBOARDING_STEPS: readonly Step[] = [
  { id: 'account', label: 'Create your account' },
  { id: 'workspace', label: 'Name your workspace' },
  { id: 'protect', label: 'Protect your answers' },
  { id: 'first-form', label: 'Make your first form' },
];

/** "Try it now": nothing to name or protect yet; saving comes later, from the app. */
export const GUEST_STEPS: readonly Step[] = [
  { id: 'account', label: 'Start a guest workspace' },
  { id: 'first-form', label: 'Make your first form' },
  { id: 'save', label: 'Keep it with a passkey or email' },
];

export function OnboardingShell({ current, children, aside, steps = ONBOARDING_STEPS }: { current: OnboardingStepId; children: ReactNode; aside?: ReactNode; steps?: readonly Step[] }) {
  const index = Math.max(
    0,
    steps.findIndex((s) => s.id === current),
  );
  return (
    <div className="flex min-h-svh flex-col bg-[color-mix(in_oklab,var(--muted)_70%,var(--background))]">
      <header className="flex h-16 items-center justify-between px-5 sm:px-8">
        <Link to="/" aria-label="Mitome">
          <MitomeLogo />
        </Link>
        {aside}
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-4 pb-10 sm:pt-[6vh]">
        <div className="grid w-full max-w-4xl overflow-hidden rounded-2xl bg-background shadow-float ring-1 ring-foreground/[0.06] md:grid-cols-[280px_minmax(0,1fr)]">
          <aside className="border-b bg-muted/50 p-6 md:border-r md:border-b-0 md:p-8">
            <h2 className="text-lg leading-snug font-title tracking-tight">Set up Mitome</h2>
            <p className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-background px-2.5 py-1 text-xs text-muted-foreground ring-1 ring-foreground/[0.06]">
              <ClockIcon className="size-3.5" /> {steps.length > 3 ? 'About 2 minutes' : 'About a minute'}
            </p>
            <p className="mt-4 text-sm text-muted-foreground md:hidden">
              Step {index + 1} of {steps.length}: {steps[index]!.label}
            </p>
            <ol className="mt-6 hidden space-y-1 md:block">
              {steps.map((s, i) => {
                const done = i < index;
                const active = i === index;
                return (
                  <li key={s.id} className={cn('flex items-center gap-3 rounded-lg px-2 py-2 text-sm', active ? 'font-medium text-foreground' : done ? 'text-foreground' : 'text-muted-foreground')}>
                    <span
                      className={cn(
                        'flex size-6 shrink-0 items-center justify-center rounded-full text-xs tabular-nums',
                        done ? 'bg-seal text-seal-foreground' : active ? 'bg-foreground text-background' : 'ring-1 ring-border-strong',
                      )}
                    >
                      {done ? <CheckIcon className="size-3.5" strokeWidth={3} /> : i + 1}
                    </span>
                    {s.label}
                  </li>
                );
              })}
            </ol>
          </aside>
          <section className="min-w-0 p-6 sm:p-10">{children}</section>
        </div>
      </main>
      <footer className="flex items-center justify-center gap-2 px-6 pb-8 text-center text-xs text-muted-foreground">
        <Seal variant="solid" className="size-4" />
        Answers are sealed in the browser and recorded on Midnight. Mitome can’t read them.
      </footer>
      <Toaster position="bottom-center" />
    </div>
  );
}

export function StepHeading({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div className="mb-8 space-y-2">
      <h1 className="text-[28px] leading-tight font-title tracking-tight text-balance">{title}</h1>
      {description && <p className="text-[15px] text-muted-foreground text-pretty">{description}</p>}
    </div>
  );
}
