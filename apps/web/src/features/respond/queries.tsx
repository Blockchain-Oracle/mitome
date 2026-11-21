// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The public form and receipt queries, and the respondent routes' loading and
// error screens (shared by /f, /embed and /r).
import { Link, type ErrorComponentProps } from '@tanstack/react-router';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { Button } from '@mitome/ui/components/button';
import { ApiError, publicApi } from '@/lib/api';
import type { PublicForm, Receipt } from './types';

export const publicFormQuery = (slug: string) => ({
  queryKey: ['public-form', slug] as const,
  queryFn: () => publicApi<{ form: PublicForm }>(`/api/public/forms/${slug}`).then((r) => r.form),
  staleTime: 30_000,
  retry: (n: number, err: unknown) => !(err instanceof ApiError && err.status === 404) && n < 2,
});

export const receiptQuery = (id: string) => ({
  queryKey: ['receipt', id] as const,
  queryFn: () => publicApi<{ receipt: Receipt }>(`/api/public/receipts/${id}`).then((r) => r.receipt),
  retry: (n: number, err: unknown) => !(err instanceof ApiError && err.status === 404) && n < 2,
});

/** While the form loads: a calm blank page in neutral colours (the theme isn't known yet). */
export function FormPending() {
  return (
    <div className="flex min-h-svh items-center justify-center bg-background">
      <span className="size-5 animate-spin rounded-full border-2 border-muted-foreground/40 border-r-transparent" aria-label="Loading" />
    </div>
  );
}

export function FormMissing({ error, reset }: ErrorComponentProps) {
  const notFound = error instanceof ApiError && error.status === 404;
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 text-center">
      <MitomeMark className="size-8" />
      <div className="space-y-1.5">
        <h1 className="text-2xl font-title tracking-tight">{notFound ? 'This form doesn’t exist' : 'This form didn’t load'}</h1>
        <p className="text-sm text-muted-foreground">{notFound ? 'The link may be wrong, or the form was removed.' : 'Check your connection and try again.'}</p>
      </div>
      {!notFound && (
        <Button variant="outline" onClick={reset}>
          Try again
        </Button>
      )}
    </main>
  );
}

export function ReceiptMissing({ error }: ErrorComponentProps) {
  const notFound = error instanceof ApiError && error.status === 404;
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-6 bg-background p-6 text-center">
      <MitomeMark className="size-8" />
      <div className="space-y-1.5">
        <h1 className="text-2xl font-title tracking-tight">{notFound ? 'No such receipt' : 'This receipt didn’t load'}</h1>
        <p className="text-sm text-muted-foreground">{notFound ? 'Check the link. Receipts of answers that never reached Midnight are removed after a day.' : 'Check your connection and try again.'}</p>
      </div>
      <Button asChild variant="outline">
        <Link to="/">Mitome</Link>
      </Button>
    </main>
  );
}
