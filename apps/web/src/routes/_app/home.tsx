// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
//
// Home: where a workspace stands. Going live in four steps, the three things
// Mitome adds to a form (a fair draw, the claims inbox, signed announcements),
// what this workspace has on Midnight, and the latest forms. Every tick is read
// from real state.
import { Link, createFileRoute } from '@tanstack/react-router';
import { useQuery, useSuspenseQuery } from '@tanstack/react-query';
import { ArrowRightIcon, ArrowUpRightIcon, PlusIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Skeleton } from '@mitome/ui/components/skeleton';
import { Spinner } from '@mitome/ui/components/spinner';
import { formsQuery, midnightStatus } from '@/features/forms/queries';
import { FormStatusLabel } from '@/features/forms/status';
import { claimsQuery } from '@/features/inbox/queries';
import { workspaceKeysQuery } from '@/features/account/queries';
import { openKeepWorkspace } from '@/features/account/keep-workspace';
import { TEMPLATES } from '@/features/templates/catalog';
import { useStartFromTemplate } from '@/features/templates/template-grid';
import { AnnouncementPreview, DrawPreview, InboxPreview, Marker, PreviewStage, ProductCard, Stat, StepItem, TicketPreview, type Step } from '@/features/home/parts';
import { networkOf } from '@/lib/networks';
import { DOCS_URL } from '@/lib/constants';
import { timeAgo } from '@/lib/time';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';

export const Route = createFileRoute('/_app/home')({
  staticData: { title: 'Home' },
  loader: ({ context }) => Promise.all([context.queryClient.ensureQueryData(formsQuery()), context.queryClient.ensureQueryData(claimsQuery)]),
  pendingComponent: HomeSkeleton,
  component: Home,
});

function Home() {
  const { me } = Route.useRouteContext();
  const { data: forms } = useSuspenseQuery(formsQuery());
  const { data: claims } = useSuspenseQuery(claimsQuery);
  const guest = me.user.isGuest;
  const team = useQuery({ ...workspaceKeysQuery, enabled: !guest });
  const status = useQuery(midnightStatus);
  const lottery = useStartFromTemplate(true);
  const ticketLottery = TEMPLATES.find((t) => t.id === 'ticket-lottery')!;

  const draft = forms.find((f) => !f.contractAddress);
  const live = forms.filter((f) => f.contractAddress);
  const firstLive = live[0];
  const drawForm = forms.find((f) => f.entry?.kind === 'draw');
  const ticketed = forms.find((f) => f.tickets);
  const entries = forms.reduce((n, f) => n + f.responses, 0);
  const toForm = (id: string, tab?: 'share' | 'results' | 'settings') => <Link to="/forms/$formId" params={{ formId: id }} search={tab ? { tab } : {}} />;
  const toTemplates = <Link to="/templates" />;

  const goLive: Step[] = [
    { id: 'form', title: 'Make a form', description: 'Start from a fair-entry template and change anything.', done: forms.length > 0, target: toTemplates },
    {
      id: 'publish',
      title: 'Publish it on Midnight',
      description: 'It gets its own contract, which takes one entry per person.',
      done: live.length > 0,
      target: draft ? toForm(draft.id) : toTemplates,
    },
    {
      id: 'entry',
      title: 'Get your first entry',
      description: 'Open its link on your phone and enter. No wallet needed.',
      done: entries > 0,
      target: firstLive ? toForm(firstLive.id, 'share') : draft ? toForm(draft.id) : toTemplates,
    },
    guest
      ? { id: 'keep', title: 'Keep this workspace', description: 'Add a passkey or your email, so you can come back.', done: false, target: <button type="button" onClick={openKeepWorkspace} /> }
      : {
          id: 'team',
          title: 'Invite a teammate',
          description: 'They open answers with a key of their own.',
          done: (team.data?.members.length ?? 0) > 1,
          target: <Link to="/settings" hash="team" />,
        },
  ];
  const done = goLive.filter((s) => s.done).length;

  return (
    <div>
      <section className="border-b bg-canvas">
        <div className="mx-auto w-full max-w-6xl px-4 pt-10 pb-8 sm:px-6 md:pt-12">
          <p className="eyebrow flex items-center gap-2">
            <Marker /> {me.workspace?.name ?? 'Your workspace'}
          </p>
          <h1 className="mt-4 max-w-3xl text-[28px] leading-[1.1] font-title tracking-[-0.03em] text-balance sm:text-[34px]">
            Hand out spots fairly. <span className="text-muted-foreground">One real person, one entry, sealed on Midnight.</span>
          </h1>
          <div className="mt-8 flex items-center gap-3">
            <h2 className="text-[15px] font-medium">Go live with Mitome</h2>
            <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
              <span className="flex gap-0.5" aria-hidden>
                {goLive.map((s) => (
                  <span key={s.id} className={s.done ? 'h-1 w-4 bg-seal' : 'h-1 w-4 bg-border-strong'} />
                ))}
              </span>
              {done} of {goLive.length} done
            </span>
          </div>
          <ol className="mt-3 grid gap-x-8 gap-y-1 sm:grid-cols-2 xl:grid-cols-4">
            {goLive.map((s, i) => (
              <li key={s.id}>
                <StepItem step={s} index={i} />
              </li>
            ))}
          </ol>
        </div>
      </section>

      <div className="mx-auto w-full max-w-6xl space-y-12 px-4 py-10 sm:px-6">
        <section aria-labelledby="explore">
          <h2 id="explore" className="mb-5 text-[19px] font-title tracking-tight">
            Explore and set up
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            <ProductCard
              preview={
                <PreviewStage>
                  <DrawPreview />
                </PreviewStage>
              }
              title="Fair draw"
              description="Midnight picks the winners after entries close, from a block nobody could know in advance. Anyone can redo the draw."
              steps={[
                {
                  id: 'lottery',
                  title: 'Start a ticket lottery',
                  description: 'One entry per real person, 20 winners.',
                  done: Boolean(drawForm),
                  target: <button type="button" disabled={lottery.startingId !== null} onClick={() => lottery.start(ticketLottery)} />,
                },
                {
                  id: 'sealed',
                  title: 'See a draw sealed',
                  description: 'The result is recorded on Midnight, once.',
                  done: forms.some((f) => f.entry?.kind === 'draw' && f.entry.drawn),
                  target: drawForm ? toForm(drawForm.id, 'results') : <a href={`${DOCS_URL}/midnight/fair-draw`} target="_blank" rel="noreferrer" />,
                },
              ]}
              footer={
                lottery.startingId ? (
                  <span className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Spinner /> Making your lottery…
                  </span>
                ) : (
                  <a href={`${DOCS_URL}/midnight/fair-draw`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                    How the draw works <ArrowUpRightIcon className="size-3.5" />
                  </a>
                )
              }
            />
            <ProductCard
              preview={
                <PreviewStage>
                  <TicketPreview />
                </PreviewStage>
              }
              title="Tickets and check-in"
              description="Each spot gets a ticket with a code that renews itself. Scan it at the door from your phone; it’s checked against Midnight and works once."
              steps={[
                {
                  id: 'tickets',
                  title: 'Turn on tickets',
                  description: 'In a form’s settings, with the event’s date and place.',
                  done: forms.some((f) => f.tickets),
                  target: firstLive ? toForm(firstLive.id, 'settings') : toTemplates,
                },
                {
                  id: 'door',
                  title: 'Check in your first guest',
                  description: 'Open check-in on your phone, or send a door link.',
                  done: forms.some((f) => (f.checkedIn ?? 0) > 0),
                  target: ticketed ? <Link to="/check-in/$formId" params={{ formId: ticketed.id }} /> : firstLive ? toForm(firstLive.id, 'share') : toTemplates,
                },
              ]}
              footer={
                <a href={`${DOCS_URL}/events/tickets`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                  How tickets work <ArrowUpRightIcon className="size-3.5" />
                </a>
              }
            />
            <ProductCard
              preview={
                <PreviewStage>
                  <InboxPreview />
                </PreviewStage>
              }
              title="Claims inbox"
              description="Winners claim their spot with a short note, sealed to your team’s keys. Mitome never learns who won."
              steps={[
                { id: 'claim', title: 'Get your first claim', description: 'Winners claim from their own receipt.', done: claims.length > 0, target: <Link to="/claims" /> },
                { id: 'handled', title: 'Mark one handled', description: 'Open ones stay at the top.', done: claims.some((c) => c.handledAt), target: <Link to="/claims" /> },
              ]}
              footer={
                <Link to="/claims" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                  Open inbox <ArrowRightIcon className="size-3.5" />
                </Link>
              }
            />
            <ProductCard
              preview={
                <PreviewStage>
                  <AnnouncementPreview />
                </PreviewStage>
              }
              title="Announcements"
              description="Post an update to everyone who entered. It’s signed with the key in your form’s contract, so they know it’s you."
              steps={[
                { id: 'live', title: 'Publish a form', description: 'Updates are checked against its contract.', done: live.length > 0, target: draft ? toForm(draft.id) : toTemplates },
                {
                  id: 'post',
                  title: 'Post your first update',
                  description: 'It shows on the entries page and every receipt.',
                  done: forms.some((f) => f.announcements > 0),
                  target: firstLive ? toForm(firstLive.id, 'results') : toTemplates,
                },
              ]}
              footer={
                <Link to="/forms" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                  Pick a form <ArrowRightIcon className="size-3.5" />
                </Link>
              }
            />
          </div>
        </section>

        <section aria-labelledby="on-midnight" className="rounded-xl border bg-canvas p-5 sm:p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="on-midnight" className="flex items-center gap-2 text-[15px] font-medium">
              <MidnightMark className="text-midnight" title="" aria-hidden /> On Midnight
            </h2>
            <a href={`${DOCS_URL}/midnight`} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
              How Mitome uses Midnight <ArrowUpRightIcon className="size-3.5" />
            </a>
          </div>
          <div className="mt-5 grid gap-6 sm:grid-cols-3">
            <Stat label="Forms with a contract" value={live.length} hint="Each one records every entry once, with its own receipt." />
            <Stat label="Entries recorded" value={entries.toLocaleString()} hint="Each proven in the person’s own browser." />
            <Stat
              label="Networks"
              value={
                <span className="flex flex-wrap gap-x-3 gap-y-1 text-[17px]">
                  {(status.data?.midnight.networks ?? []).map((n) => (
                    <span key={n.network} className="flex items-center gap-1.5">
                      <span className={n.status === 'ready' ? 'size-1.5 rounded-full bg-success' : 'size-1.5 rounded-full bg-warning'} aria-hidden />
                      {networkOf(n.network).short}
                    </span>
                  ))}
                  {!status.data && <Skeleton className="h-5 w-24" />}
                </span>
              }
              hint="Mitome pays the network fees."
            />
          </div>
        </section>

        <section aria-labelledby="recent">
          <div className="mb-3 flex items-center justify-between">
            <h2 id="recent" className="text-[19px] font-title tracking-tight">
              Recent forms
            </h2>
            {forms.length > 0 ? (
              <Link to="/forms" className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
                All forms <ArrowRightIcon className="size-3.5" />
              </Link>
            ) : (
              <Button size="sm" asChild>
                <Link to="/templates">
                  <PlusIcon /> New form
                </Link>
              </Button>
            )}
          </div>
          {forms.length === 0 ? (
            <p className="rounded-xl border border-dashed px-5 py-8 text-center text-sm text-muted-foreground">Your forms show up here.</p>
          ) : (
            <ul className="divide-y overflow-hidden rounded-xl border bg-card">
              {forms.slice(0, 4).map((f) => (
                <li key={f.id}>
                  <Link to="/forms/$formId" params={{ formId: f.id }} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-muted/60">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{f.title}</span>
                      <span className="mt-0.5 flex items-center gap-3">
                        <FormStatusLabel status={f.status} network={f.network} opensAt={f.opensAt} closesAt={f.closesAt} />
                        <span className="text-xs text-subtle-foreground">Edited {timeAgo(f.updatedAt)}</span>
                      </span>
                    </span>
                    <span className="text-sm tabular-nums">
                      {f.responses}
                      <span className="ml-1 text-xs text-subtle-foreground">{f.entry ? 'entered' : f.responses === 1 ? 'answer' : 'answers'}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div>
      <div className="border-b bg-canvas">
        <div className="mx-auto max-w-6xl space-y-4 px-4 pt-12 pb-8 sm:px-6">
          <Skeleton className="h-3 w-32" />
          <Skeleton className="h-9 w-full max-w-2xl" />
          <div className="grid gap-4 pt-6 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-10 sm:px-6 md:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-96 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
