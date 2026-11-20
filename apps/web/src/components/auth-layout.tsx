import type { ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { Toaster } from '@mitome/ui/components/sonner';

/** Sign-in, setup and unlock: the mark top-left, one calm column in the middle. */
export function AuthLayout({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="flex min-h-svh flex-col bg-sidebar">
      <header className="flex h-16 items-center px-6">
        <Link to="/" className="inline-flex items-center gap-2 text-[15px] font-semibold tracking-tight [--mark-cut:var(--sidebar)]">
          <MitomeMark />
          Mitome
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pt-[12vh] pb-16">
        <div className="w-full max-w-[400px]">{children}</div>
      </main>
      {footer && <footer className="px-6 pb-8 text-center text-xs text-subtle-foreground">{footer}</footer>}
      <Toaster position="bottom-center" />
    </div>
  );
}

export function AuthHeading({ title, description }: { title: string; description?: ReactNode }) {
  return (
    <div className="mb-8 space-y-2">
      <h1 className="text-2xl font-title tracking-[-0.04em]">{title}</h1>
      {description && <p className="text-sm text-muted-foreground">{description}</p>}
    </div>
  );
}
