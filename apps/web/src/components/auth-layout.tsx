import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { MitomeLogo } from '@mitome/ui/components/mitome-mark';
import { Toaster } from '@mitome/ui/components/sonner';

/** Sign-in, unlock and invitations: the logo top-left, one card in the middle (the same look as setup). */
export function AuthLayout({ children, footer, aside }: { children: ReactNode; footer?: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-[color-mix(in_oklab,var(--muted)_70%,var(--background))]">
      <header className="flex h-16 items-center justify-between px-5 sm:px-8">
        <Link to="/" aria-label="Mitome">
          <MitomeLogo />
        </Link>
        {aside}
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-[8vh] pb-16">
        <div className="w-full max-w-[440px] rounded-2xl bg-background p-7 shadow-float ring-1 ring-foreground/[0.06] sm:p-9">{children}</div>
      </main>
      {footer && <footer className="px-6 pb-8 text-center text-xs text-muted-foreground">{footer}</footer>}
      <Toaster position="bottom-center" />
    </div>
  );
}

export function AuthHeading({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div className="mb-8 space-y-2">
      <h1 className="text-[26px] leading-tight font-title tracking-tight">{title}</h1>
      {description && <p className="text-[15px] text-muted-foreground">{description}</p>}
    </div>
  );
}
