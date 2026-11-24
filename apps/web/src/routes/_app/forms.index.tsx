import { useMemo, useState } from 'react';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArchiveIcon, ArchiveRestoreIcon, ArrowUpRightIcon, CopyIcon, MoreHorizontalIcon, PlusIcon, SearchIcon, ShieldCheckIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@mitome/ui/components/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@mitome/ui/components/input-group';
import { Skeleton } from '@mitome/ui/components/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@mitome/ui/components/tooltip';
import { Seal } from '@mitome/ui/components/seal';
import { toast } from '@mitome/ui/components/sonner';
import { Page, PageHeader } from '@/components/page';
import { formsQuery, useArchiveForm, useDuplicateForm } from '@/features/forms/queries';
import { FormStatusLabel } from '@/features/forms/status';
import { CHECK_LABELS, STARTER_TEMPLATES } from '@/features/templates/catalog';
import { TemplateGrid, useStartFromTemplate } from '@/features/templates/template-grid';
import { networkOf } from '@/lib/networks';
import { timeAgo } from '@/lib/time';
import type { FormSummary } from '@/lib/api';
import { cn } from '@mitome/ui/lib/utils';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';

type FormsSearch = { view?: 'archived' };

export const Route = createFileRoute('/_app/forms/')({
  staticData: { title: 'Forms' },
  validateSearch: (search: Record<string, unknown>): FormsSearch => (search.view === 'archived' ? { view: 'archived' } : {}),
  loaderDeps: ({ search }) => ({ archived: search.view === 'archived' }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(formsQuery(deps.archived)),
  pendingComponent: FormsSkeleton,
  component: FormsPage,
});

function FormsPage() {
  const archived = Route.useSearch().view === 'archived';
  const { data: forms } = useSuspenseQuery(formsQuery(archived));
  const [search, setSearch] = useState('');
  const shown = useMemo(() => forms.filter((f) => f.title.toLowerCase().includes(search.trim().toLowerCase())), [forms, search]);

  if (forms.length === 0 && !archived) return <NoForms />;

  return (
    <Page>
      <PageHeader
        title="Forms"
        actions={
          <Button asChild>
            <Link to="/templates">
              <PlusIcon />
              New form
            </Link>
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <InputGroup className="max-w-sm">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput placeholder="Search forms" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search forms" />
        </InputGroup>
        <nav className="ml-auto flex items-center gap-0.5 rounded-lg bg-muted p-0.5" aria-label="Which forms">
          {([
            ['Active', {}],
            ['Archived', { view: 'archived' }],
          ] as const).map(([label, to]) => {
            const current = (label === 'Archived') === archived;
            return (
              <Link
                key={label}
                to="/forms"
                search={to}
                aria-current={current ? 'page' : undefined}
                className={cn('rounded-md px-3 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground', current && 'bg-background font-medium text-foreground shadow-sm')}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="overflow-hidden rounded-xl border bg-card">
        {forms.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">Nothing archived. An archived form keeps its answers, and its link stops working until you restore it.</p>
        ) : shown.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">No forms match “{search}”.</p>
        ) : (
          <ul className="divide-y">
            {shown.map((f) => (
              <FormRow key={f.id} form={f} archived={archived} />
            ))}
          </ul>
        )}
      </div>
    </Page>
  );
}

function FormRow({ form, archived }: { form: FormSummary; archived: boolean }) {
  const navigate = useNavigate();
  const duplicate = useDuplicateForm();
  const archive = useArchiveForm();
  return (
    <li className="group relative flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/50">
      <div className="min-w-0 flex-1">
        <Link to="/forms/$formId" params={{ formId: form.id }} className="block truncate text-[15px] font-medium outline-none after:absolute after:inset-0 focus-visible:underline">
          {form.title}
        </Link>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <FormStatusLabel status={form.status} network={form.network} opensAt={form.opensAt} closesAt={form.closesAt} />
          {form.contractAddress && <ContractChip address={form.contractAddress} network={form.network} />}
          {form.entry && <EntryChip entry={form.entry} taken={form.responses} />}
          <span className="text-xs text-subtle-foreground">Edited {timeAgo(form.updatedAt)}</span>
        </div>
      </div>
      {form.checks.length > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="relative z-10 hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
              <ShieldCheckIcon className="size-3.5 text-muted-foreground" />
              {form.checks.length} {form.checks.length === 1 ? 'check' : 'checks'}
            </span>
          </TooltipTrigger>
          <TooltipContent>{form.checks.map((c) => CHECK_LABELS[c]).join(' · ')}</TooltipContent>
        </Tooltip>
      )}
      <div className="w-28 text-right">
        <div className="text-sm tabular-nums">
          {form.responses}
          <span className="ml-1 text-xs text-subtle-foreground">{form.entry ? 'entered' : form.responses === 1 ? 'answer' : 'answers'}</span>
        </div>
        {form.contractAddress && <div className="text-[11px] text-subtle-foreground">on Midnight</div>}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="relative z-10 text-muted-foreground" aria-label={`Actions for ${form.title}`}>
            <MoreHorizontalIcon />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          <DropdownMenuItem
            onSelect={() =>
              duplicate.mutate(form.id, {
                onSuccess: (copy) => {
                  toast.success('Form duplicated');
                  void navigate({ to: '/forms/$formId', params: { formId: copy.id } });
                },
              })
            }
          >
            <CopyIcon />
            Duplicate
          </DropdownMenuItem>
          {archived ? (
            <DropdownMenuItem onSelect={() => archive.mutate({ id: form.id, archive: false }, { onSuccess: () => toast.success('Form restored to Active') })}>
              <ArchiveRestoreIcon />
              Restore
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              onSelect={() =>
                archive.mutate(
                  { id: form.id, archive: true },
                  { onSuccess: () => toast('Form archived', { description: 'Its link stops working until you restore it.', action: { label: 'Undo', onClick: () => archive.mutate({ id: form.id, archive: false }) } }) },
                )
              }
            >
              <ArchiveIcon />
              Archive
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function NoForms() {
  const { start, startingId } = useStartFromTemplate(true);
  return (
    <Page>
      <PageHeader
        title="Forms"
        actions={
          <Button variant="outline" asChild>
            <Link to="/templates">All templates</Link>
          </Button>
        }
      />
      <p className="eyebrow mb-3 flex items-center gap-2">
        <span aria-hidden className="size-2 bg-seal" /> Start with a fair-entry form
      </p>
      <p className="mb-6 max-w-2xl font-serif text-[17px] leading-relaxed text-muted-foreground">
        Each hands out something limited: one real person, one entry, with spots going first come or drawn on Midnight. Change anything after.
      </p>
      <TemplateGrid templates={STARTER_TEMPLATES} start={start} startingId={startingId} />
    </Page>
  );
}

/** The form's own Midnight contract, short, linked to a public explorer where the network has one. */
function ContractChip({ address, network }: { address: string; network: string | null }) {
  const net = networkOf(network);
  const short = `${address.slice(0, 6)}…${address.slice(-4)}`;
  const body = (
    <>
      <MidnightMark className="size-3.5 text-midnight" title="" aria-hidden />
      <span className="font-mono">{short}</span>
      {net.explorer && <ArrowUpRightIcon className="size-3" />}
    </>
  );
  const className = 'relative z-10 inline-flex items-center gap-1.5 text-xs text-muted-foreground';
  return net.explorer ? (
    <a href={net.explorer(address)} target="_blank" rel="noreferrer" className={cn(className, 'hover:text-midnight')} aria-label={`Contract ${short} on ${net.label}`}>
      {body}
    </a>
  ) : (
    <span className={className} title={`Contract on ${net.label}`}>
      {body}
    </span>
  );
}

/** How the form hands out spots, from what people see. */
function EntryChip({ entry, taken }: { entry: NonNullable<FormSummary['entry']>; taken: number }) {
  if (entry.kind === 'first-come') {
    const left = Math.max(0, entry.limit - taken);
    return <span className="text-xs text-muted-foreground tabular-nums">{left === 0 ? `Full · ${entry.limit} spots` : `${left} of ${entry.limit} spots left`}</span>;
  }
  if (entry.drawn)
    return (
      <span className="inline-flex items-center gap-1 text-xs text-seal">
        <Seal variant="solid" className="size-3.5" /> Drawn · {entry.winners} {entry.winners === 1 ? 'winner' : 'winners'}
      </span>
    );
  const closes = entry.closesAt ? new Date(entry.closesAt) : null;
  return (
    <span className="text-xs text-muted-foreground">
      Draw · {entry.winners} {entry.winners === 1 ? 'winner' : 'winners'}
      {closes && (closes.getTime() > Date.now() ? ` · closes ${timeAgo(closes)}` : ' · drawing soon')}
    </span>
  );
}

function FormsSkeleton() {
  return (
    <Page>
      <PageHeader title="Forms" />
      <Skeleton className="mb-4 h-8 max-w-sm" />
      <div className="divide-y rounded-xl border">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-4">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-4 w-16" />
          </div>
        ))}
      </div>
    </Page>
  );
}
