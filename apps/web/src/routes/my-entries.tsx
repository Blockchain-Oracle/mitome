import { useEffect, useState } from 'react';
import { createFileRoute, Link } from '@tanstack/react-router';
import { useQueries } from '@tanstack/react-query';
import { ChevronRightIcon, LockIcon, TicketIcon } from 'lucide-react';
import { entryLabel } from '@mitome/contract/draw';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { Seal } from '@mitome/ui/components/seal';
import { Spinner } from '@mitome/ui/components/spinner';
import { allAnswers, type SentAnswer } from '@/features/respond/local-store';
import { receiptQuery } from '@/features/respond/queries';
import type { Receipt } from '@/features/respond/types';
import { eventWhen } from '@/features/tickets/event';

// Everything this browser has entered, with each receipt's state. The list is
// read from this device only (the keys never leave it); Mitome's server only
// answers "what's the state of receipt X", as it does for anyone with the link.
export const Route = createFileRoute('/my-entries')({
  staticData: { title: 'Your entries', standalone: true },
  component: MyEntries,
});

function MyEntries() {
  const [entries, setEntries] = useState<SentAnswer[] | null>(null);
  useEffect(() => {
    void allAnswers().then(setEntries);
  }, []);
  const receipts = useQueries({ queries: (entries ?? []).map((e) => ({ ...receiptQuery(e.receiptId), retry: false })) });

  return (
    <main className="min-h-svh bg-canvas px-4 py-10 md:py-16">
      <div className="mx-auto w-full max-w-md space-y-6">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <MitomeMark className="size-5 text-foreground" /> Your entries
        </p>
        <div className="space-y-1.5">
          <h1 className="text-[26px] leading-tight font-title tracking-tight">Entries from this browser</h1>
          <p className="flex gap-2 text-sm text-muted-foreground">
            <LockIcon className="mt-0.5 size-3.5 shrink-0" />
            Kept only on this device. Mitome doesn’t know they’re yours. To have them on your phone too, open a receipt and use “Open on another device”.
          </p>
        </div>
        {entries === null ? (
          <Spinner />
        ) : entries.length === 0 ? (
          <p className="rounded-xl border bg-background p-5 text-sm text-muted-foreground">Nothing entered from this browser yet.</p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-xl border bg-background">
            {entries.map((e, i) => (
              <EntryRow key={e.receiptId} entry={e} receipt={receipts[i]?.data} loading={receipts[i]?.isPending ?? false} />
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}

function EntryRow({ entry, receipt, loading }: { entry: SentAnswer; receipt: Receipt | undefined; loading: boolean }) {
  const state = !receipt
    ? loading
      ? null
      : 'Receipt not found'
    : receipt.deletedAt
      ? 'Answer deleted'
      : receipt.status !== 'recorded'
        ? receipt.status === 'rejected'
          ? 'Not recorded'
          : receipt.status === 'rebuild'
            ? 'Open to finish recording' // The receipt page re-makes the stale proof from this browser.
            : 'Recording…'
        : receipt.ticket?.holds
          ? receipt.ticket.checkedInAt
            ? 'Checked in'
            : 'Ticket ready'
          : receipt.draw?.won === true
            ? 'You won'
            : receipt.draw?.won === false
              ? 'Not drawn'
              : receipt.draw
                ? 'In the draw'
                : 'Recorded on Midnight';
  const good = state === 'Ticket ready' || state === 'You won' || state === 'Recorded on Midnight' || state === 'Checked in';
  return (
    <li>
      <Link to="/r/$id" params={{ id: entry.receiptId }} className="flex items-center gap-3 px-4 py-3.5 transition-colors hover:bg-muted/40">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
          {receipt?.ticket?.holds ? <TicketIcon className="size-4" /> : <Seal variant="solid" className="size-4 text-seal" title="" aria-hidden />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-medium leading-snug">{receipt?.form.title ?? entry.formTitle}</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {receipt?.form.event ? eventWhen(receipt.form.event) : `Entered ${new Date(entry.sentAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}`}
            {' · '}
            <span className="font-mono">{entryLabel(BigInt(entry.nullifier))}</span>
          </span>
          <span className={`mt-1.5 flex items-center gap-1.5 text-xs font-medium ${good ? 'text-seal' : 'text-muted-foreground'}`}>
            {state === null ? (
              <Spinner className="size-3" />
            ) : state === 'Recorded on Midnight' ? (
              <>
                <MidnightMark className="size-3.5 text-midnight" title="" aria-hidden /> {state}
              </>
            ) : (
              state
            )}
          </span>
        </span>
        <ChevronRightIcon className="size-4 shrink-0 text-subtle-foreground" />
      </Link>
    </li>
  );
}
