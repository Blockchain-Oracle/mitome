// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// The claims inbox: every winner's sealed note, across all forms, opened here
// with this member's key. Like a help desk inbox, minus the people: Mitome
// never learns who won, only the note each winner chose to send.
import { useMemo } from 'react';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArrowLeftIcon, ArrowUpRightIcon, CheckIcon, CopyIcon, InboxIcon, LockKeyholeIcon, RotateCcwIcon, TicketIcon } from 'lucide-react';
import { entryLabel } from '@mitome/contract/draw';
import { Button } from '@mitome/ui/components/button';
import { Seal } from '@mitome/ui/components/seal';
import { Skeleton } from '@mitome/ui/components/skeleton';
import { toast } from '@mitome/ui/components/sonner';
import { cn } from '@mitome/ui/lib/utils';
import { claimsQuery, openClaimRow, useMarkHandled, type OpenedClaim } from '@/features/inbox/queries';
import { timeAgo } from '@/lib/time';

type ClaimsSearch = { view?: 'handled'; claim?: string };

export const Route = createFileRoute('/_app/claims')({
  staticData: { title: 'Claims' },
  validateSearch: (s: Record<string, unknown>): ClaimsSearch => ({
    view: s['view'] === 'handled' ? 'handled' : undefined,
    claim: typeof s['claim'] === 'string' ? s['claim'] : undefined,
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(claimsQuery),
  pendingComponent: ClaimsSkeleton,
  component: ClaimsPage,
});

function ClaimsPage() {
  const { keys } = Route.useRouteContext();
  const { view, claim: selectedId } = Route.useSearch();
  const { data } = useSuspenseQuery(claimsQuery);
  const claims = useMemo(() => data.map((c) => openClaimRow(c, keys)), [data, keys]);
  const handled = view === 'handled';
  const shown = claims.filter((c) => Boolean(c.handledAt) === handled);
  const open = claims.filter((c) => !c.handledAt).length;
  const selected = claims.find((c) => c.id === selectedId) ?? null;

  if (claims.length === 0) return <NoClaims />;

  return (
    <div className="grid h-full min-h-0 md:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
      <section aria-label="Claims" className={cn('flex min-h-0 flex-col border-r', selected && 'max-md:hidden')}>
        <div className="border-b px-4 pt-5 pb-3 sm:px-5">
          <h1 className="text-xl font-title tracking-tight">Claims</h1>
          <nav className="mt-3 flex gap-4 text-sm" aria-label="Which claims">
            {(
              [
                ['Open', undefined, open],
                ['Handled', 'handled', claims.length - open],
              ] as const
            ).map(([label, v, n]) => {
              const current = v === view;
              return (
                <Link
                  key={label}
                  to="/claims"
                  search={v ? { view: v } : {}}
                  aria-current={current ? 'page' : undefined}
                  className={cn('-mb-3 border-b-2 pb-2.5 text-muted-foreground transition-colors hover:text-foreground', current ? 'border-foreground font-medium text-foreground' : 'border-transparent')}
                >
                  {label} <span className="tabular-nums text-subtle-foreground">{n}</span>
                </Link>
              );
            })}
          </nav>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {shown.length === 0 ? (
            <li className="px-5 py-10 text-center text-sm text-muted-foreground">{handled ? 'Nothing handled yet.' : 'All caught up.'}</li>
          ) : (
            shown.map((c) => <ClaimRowItem key={c.id} claim={c} active={c.id === selectedId} view={view} />)
          )}
        </ul>
      </section>
      <section aria-label="Claim" className={cn('min-h-0 overflow-y-auto', !selected && 'max-md:hidden')}>
        {selected ? <ClaimDetail claim={selected} view={view} /> : <PickOne />}
      </section>
    </div>
  );
}

function ClaimRowItem({ claim, active, view }: { claim: OpenedClaim; active: boolean; view?: 'handled' }) {
  return (
    <li>
      <Link
        to="/claims"
        search={{ view, claim: claim.id }}
        aria-current={active ? 'true' : undefined}
        className={cn('flex gap-3 border-b px-4 py-3.5 transition-colors outline-none hover:bg-muted/60 focus-visible:bg-muted sm:px-5', active && 'bg-muted')}
      >
        <span className="mt-1 flex size-2 shrink-0 items-center justify-center" aria-hidden>
          {!claim.handledAt && <span className="size-2 rounded-full bg-seal" />}
        </span>
        <span className="min-w-0 flex-1 space-y-1">
          <span className="flex items-baseline gap-2">
            <span className="truncate text-sm font-medium">{claim.formTitle}</span>
            <span className="ml-auto shrink-0 text-xs text-subtle-foreground tabular-nums">{timeAgo(claim.createdAt)}</span>
          </span>
          <span className="block truncate text-[13px] text-muted-foreground">{claim.note ? claim.note.message : 'Sealed before your key was added'}</span>
          <span className="block font-mono text-[11px] text-subtle-foreground">Winner {entryLabel(BigInt(claim.nullifier))}</span>
        </span>
      </Link>
    </li>
  );
}

function ClaimDetail({ claim, view }: { claim: OpenedClaim; view?: 'handled' }) {
  const navigate = useNavigate();
  const mark = useMarkHandled();
  const handled = Boolean(claim.handledAt);
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    toast.success('Copied');
  };
  const toggle = () =>
    mark.mutate(
      { id: claim.id, handled: !handled },
      {
        onSuccess: () => {
          toast(handled ? 'Moved back to Open' : 'Marked as handled', {
            action: { label: 'Undo', onClick: () => mark.mutate({ id: claim.id, handled }) },
          });
          void navigate({ to: '/claims', search: { view } });
        },
      },
    );

  return (
    <article className="mx-auto max-w-2xl px-4 py-6 sm:px-8 sm:py-8">
      <Button variant="ghost" size="sm" className="-ml-2 mb-4 text-muted-foreground md:hidden" asChild>
        <Link to="/claims" search={{ view }}>
          <ArrowLeftIcon /> Claims
        </Link>
      </Button>
      <p className="eyebrow flex items-center gap-2">
        <Seal variant="solid" className="size-3.5" /> Winner {entryLabel(BigInt(claim.nullifier))}
      </p>
      <h2 className="mt-3 text-2xl font-title tracking-tight">{claim.formTitle}</h2>
      <p className="mt-1 text-sm text-muted-foreground">Claimed {timeAgo(claim.createdAt)}</p>

      {claim.note ? (
        <div className="mt-6 space-y-4 rounded-xl border bg-background p-5">
          <p className="text-[15px] leading-relaxed whitespace-pre-wrap">{claim.note.message}</p>
          {claim.note.contact && (
            <div className="flex items-center gap-2 border-t pt-4 text-sm">
              <span className="text-muted-foreground">Contact</span>
              <span className="min-w-0 truncate font-medium" translate="no">
                {claim.note.contact}
              </span>
              <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Copy contact" onClick={() => void copy(claim.note!.contact!)}>
                <CopyIcon />
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-6 rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
          This note was sealed to the keys the form held when the winner claimed, before yours was added. A teammate whose key it was sealed to can read it.
        </div>
      )}

      <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
        <LockKeyholeIcon className="mt-0.5 size-3.5 shrink-0" />
        Sealed to your team’s keys and signed with the winning entry’s own key, so only a winner could send it. Mitome can’t read it.
      </p>

      <div className="mt-8 flex flex-wrap gap-2">
        <Button onClick={toggle} disabled={mark.isPending} variant={handled ? 'outline' : 'default'}>
          {handled ? <RotateCcwIcon /> : <CheckIcon />}
          {handled ? 'Move back to Open' : 'Mark as handled'}
        </Button>
        <Button variant="outline" asChild>
          <Link to="/forms/$formId" params={{ formId: claim.formId }}>
            Open form
          </Link>
        </Button>
        <Button variant="ghost" asChild>
          <a href={`/r/${claim.receiptId}`} target="_blank" rel="noreferrer">
            Their receipt <ArrowUpRightIcon data-icon="inline-end" />
          </a>
        </Button>
      </div>
    </article>
  );
}

function PickOne() {
  return (
    <div className="flex h-full min-h-80 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-muted-foreground">
      <InboxIcon className="size-6 text-subtle-foreground" />
      Pick a claim to read it.
    </div>
  );
}

function NoClaims() {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-start px-4 py-16 sm:px-6">
      <p className="eyebrow flex items-center gap-2">
        <Seal variant="solid" className="size-3.5" /> Claims
      </p>
      <h1 className="mt-4 text-[28px] leading-tight font-title tracking-tight text-balance">
        Winners’ notes land here. <span className="text-muted-foreground">Nobody else’s.</span>
      </h1>
      <p className="mt-4 font-serif text-[17px] leading-relaxed text-muted-foreground">
        When a draw picks its winners, each one can claim their spot from their receipt with a short note, like where to send a ticket. It’s sealed to your team’s keys, so only you read it.
      </p>
      <div className="mt-8 flex gap-2">
        <Button asChild>
          <Link to="/templates">
            <TicketIcon /> Start a ticket lottery
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/home">Back to Home</Link>
        </Button>
      </div>
    </div>
  );
}

function ClaimsSkeleton() {
  return (
    <div className="grid h-full md:grid-cols-[360px_1fr]">
      <div className="space-y-3 border-r p-5">
        <Skeleton className="h-6 w-24" />
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 w-full" />
        ))}
      </div>
    </div>
  );
}
