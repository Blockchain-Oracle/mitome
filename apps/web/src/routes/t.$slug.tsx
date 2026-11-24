import { createFileRoute, Link } from '@tanstack/react-router';
import { ScanLineIcon, TicketIcon } from 'lucide-react';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { FormMissing, FormPending, publicFormQuery } from '@/features/respond/queries';
import { eventWhen } from '@/features/tickets/event';
import { AddToCalendar } from '@/features/tickets/add-to-calendar';

// Where a phone's own camera lands when it reads a ticket's QR: says what it is.
// The code itself stays in the fragment; only Mitome's check-in page uses it.
export const Route = createFileRoute('/t/$slug')({
  staticData: { title: 'Ticket', standalone: true },
  loader: async ({ context, params }) => {
    const form = await context.queryClient.ensureQueryData(publicFormQuery(params.slug));
    return { crumb: `Ticket · ${form.document.title}`, form };
  },
  pendingComponent: FormPending,
  errorComponent: FormMissing,
  component: TicketInfo,
});

function TicketInfo() {
  const { form } = Route.useLoaderData();
  const event = form.document.settings.event;
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-sm space-y-6 rounded-2xl border bg-background p-7 text-center shadow-window">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-seal-soft text-seal">
          <TicketIcon className="size-5" />
        </span>
        <div className="space-y-1.5">
          <p className="eyebrow">A ticket for</p>
          <h1 className="text-[22px] leading-snug font-title tracking-tight text-balance">{form.document.title}</h1>
          {event && <p className="text-sm text-muted-foreground">{eventWhen(event)}</p>}
        </div>
        {event && <AddToCalendar size="sm" entry={{ title: form.document.title, event, url: `${window.location.origin}/f/${form.slug}`, note: 'Details:' }} />}
        <p className="flex gap-3 rounded-xl bg-muted/50 p-4 text-left text-sm text-muted-foreground">
          <ScanLineIcon className="mt-0.5 size-4 shrink-0 text-foreground" />
          The team scans this code at the door in Mitome. It’s checked against the entry on Midnight and works once.
        </p>
        <Link to="/f/$slug/entries" params={{ slug: form.slug }} className="inline-flex items-center gap-1.5 text-sm font-medium underline-offset-4 hover:underline">
          <MidnightMark className="size-3.5 text-midnight" title="" aria-hidden /> See the entries on Midnight
        </Link>
      </div>
      <p className="mt-6 flex items-center gap-1.5 text-xs text-muted-foreground">
        <MitomeMark className="size-3.5" /> Mitome
      </p>
    </main>
  );
}
