import { useMemo, useState } from 'react';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArchiveIcon, ArchiveRestoreIcon, ArrowUpRightIcon, CopyIcon, MoreHorizontalIcon, PlusIcon, SearchIcon, ShieldCheckIcon, Trash2Icon, Undo2Icon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@mitome/ui/components/dropdown-menu';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@mitome/ui/components/dialog';
import { Input } from '@mitome/ui/components/input';
import { Spinner } from '@mitome/ui/components/spinner';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@mitome/ui/components/input-group';
import { Skeleton } from '@mitome/ui/components/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@mitome/ui/components/tooltip';
import { Seal } from '@mitome/ui/components/seal';
import { toast } from '@mitome/ui/components/sonner';
import { Page, PageHeader } from '@/components/page';
import { formsQuery, useArchiveForm, useDuplicateForm, useTrashForm, type FormsView } from '@/features/forms/queries';
import { FormStatusLabel } from '@/features/forms/status';
import { CHECK_LABELS, STARTER_TEMPLATES } from '@/features/templates/catalog';
import { TemplateGrid, useStartFromTemplate } from '@/features/templates/template-grid';
import { networkOf } from '@/lib/networks';
import { timeAgo } from '@/lib/time';
import type { FormSummary } from '@/lib/api';
import { cn } from '@mitome/ui/lib/utils';
import { MidnightMark } from '@mitome/ui/components/midnight-mark';

type FormsSearch = { view?: 'archived' | 'trash' };

/** Days a form stays in the trash (the API purges it after). */
const TRASH_DAYS = 30;

export const Route = createFileRoute('/_app/forms/')({
  staticData: { title: 'Forms' },
  validateSearch: (search: Record<string, unknown>): FormsSearch => (search.view === 'archived' || search.view === 'trash' ? { view: search.view } : {}),
  loaderDeps: ({ search }) => ({ view: (search.view ?? 'active') as FormsView }),
  loader: ({ context, deps }) => context.queryClient.ensureQueryData(formsQuery(deps.view)),
  pendingComponent: FormsSkeleton,
  component: FormsPage,
});

function FormsPage() {
  const view: FormsView = Route.useSearch().view ?? 'active';
  const { data: forms } = useSuspenseQuery(formsQuery(view));
  const [search, setSearch] = useState('');
  const shown = useMemo(() => forms.filter((f) => f.title.toLowerCase().includes(search.trim().toLowerCase())), [forms, search]);

  if (forms.length === 0 && view === 'active') return <NoForms />;

  return (
    <Page>
      <PageHeader
        title="Forms"
        actions={
          <Button asChild>
            <Link to="/forms/new">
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
            ['Active', 'active', {}],
            ['Archived', 'archived', { view: 'archived' }],
            ['Trash', 'trash', { view: 'trash' }],
          ] as const).map(([label, v, to]) => {
            const current = v === view;
            return (
              <Link
                key={label}
                to="/forms"
                search={to}
                aria-current={current ? 'page' : undefined}
                className={cn('rounded-md px-3 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground', current && 'bg-background dark:bg-accent font-medium text-foreground shadow-sm')}
              >
                {label}
              </Link>
            );
          })}
        </nav>
      </div>
      <div className="overflow-hidden rounded-xl border bg-card">
        {forms.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">
            {view === 'trash'
              ? `The trash is empty. A deleted form waits here for ${TRASH_DAYS} days, then it’s gone for good.`
              : 'Nothing archived. An archived form keeps its answers, and its link stops working until you restore it.'}
          </p>
        ) : shown.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">No forms match “{search}”.</p>
        ) : (
          <ul className="divide-y">
            {shown.map((f) => (
              <FormRow key={f.id} form={f} view={view} />
            ))}
          </ul>
        )}
      </div>
    </Page>
  );
}

function FormRow({ form, view }: { form: FormSummary; view: FormsView }) {
  const navigate = useNavigate();
  const duplicate = useDuplicateForm();
  const archive = useArchiveForm();
  const trash = useTrashForm();
  const archived = view === 'archived';
  if (view === 'trash') return <TrashedRow form={form} />;
  const moveToTrash = () =>
    trash.mutate(
      { id: form.id, action: 'trash', from: view },
      {
        onSuccess: () =>
          toast('Moved to the trash', {
            description: `Its link stops working. Restore it from the trash within ${TRASH_DAYS} days.`,
            action: { label: 'Undo', onClick: () => trash.mutate({ id: form.id, action: 'restore', from: 'trash' }) },
          }),
      },
    );
  return (
    <li className="group relative flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/50">
      <div className="min-w-0 flex-1">
        <Link to="/forms/$formId" params={{ formId: form.id }} className="block truncate text-[15px] font-medium outline-none after:absolute after:inset-0 focus-visible:underline">
          {form.title}
        </Link>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
          <FormStatusLabel status={form.status} network={form.network} opensAt={form.opensAt} closesAt={form.closesAt} />
          {form.contractAddress && <ContractChip address={form.contractAddress} network={form.network} />}
          {form.entry && <EntryChip formId={form.id} entry={form.entry} taken={form.responses} />}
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
      {/* The count opens the answers (the row itself opens the editor's questions). */}
      {form.contractAddress ? (
        <Link
          to="/forms/$formId"
          params={{ formId: form.id }}
          search={{ tab: 'results' }}
          className="relative z-10 w-28 rounded-md text-right underline-offset-4 outline-none hover:underline focus-visible:underline"
          aria-label={`${form.responses} ${form.entry ? 'entered' : 'answers'}: open results for ${form.title}`}
        >
          <div className="text-sm tabular-nums">
            {form.responses}
            <span className="ml-1 text-xs text-subtle-foreground">{form.entry ? 'entered' : form.responses === 1 ? 'answer' : 'answers'}</span>
          </div>
          <div className="text-[11px] text-subtle-foreground">on Midnight</div>
        </Link>
      ) : (
        <div className="w-28 text-right">
          <div className="text-sm tabular-nums">
            {form.responses}
            <span className="ml-1 text-xs text-subtle-foreground">{form.entry ? 'entered' : form.responses === 1 ? 'answer' : 'answers'}</span>
          </div>
        </div>
      )}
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
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={moveToTrash} disabled={form.status === 'publishing'}>
            <Trash2Icon />
            Move to trash
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

/** A form in the trash: when it goes for good, and the way back out (or on, for good). */
function TrashedRow({ form }: { form: FormSummary }) {
  const trash = useTrashForm();
  const [confirm, setConfirm] = useState(false);
  const left = form.deletedAt ? Math.max(0, TRASH_DAYS - Math.floor((Date.now() - new Date(form.deletedAt).getTime()) / 86_400_000)) : TRASH_DAYS;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
      <div className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-medium text-muted-foreground">{form.title}</p>
        <p className="mt-1 text-xs text-subtle-foreground">
          Deleted {form.deletedAt ? timeAgo(form.deletedAt) : ''} · gone for good in {left} {left === 1 ? 'day' : 'days'}
          {form.responses > 0 && ` · ${form.responses} ${form.responses === 1 ? 'answer' : 'answers'}`}
        </p>
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => trash.mutate({ id: form.id, action: 'restore', from: 'trash' }, { onSuccess: () => toast.success('Form restored') })}>
          <Undo2Icon />
          Restore
        </Button>
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => setConfirm(true)}>
          <Trash2Icon />
          Delete forever
        </Button>
      </div>
      <DeleteForever form={form} open={confirm} onOpenChange={setConfirm} />
    </li>
  );
}

/** For good: a form with answers asks for its name typed in, since sealed answers can't come back. */
function DeleteForever({ form, open, onOpenChange }: { form: FormSummary; open: boolean; onOpenChange: (open: boolean) => void }) {
  const trash = useTrashForm();
  const [typed, setTyped] = useState('');
  const needsName = form.responses > 0;
  const ready = !needsName || typed.trim() === form.title.trim();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete “{form.title}” for good?</DialogTitle>
          <DialogDescription>
            {needsName
              ? `Its ${form.responses} sealed ${form.responses === 1 ? 'answer is' : 'answers are'} deleted from Mitome and can’t be brought back. `
              : 'It can’t be brought back. '}
            {form.contractAddress ? 'Its receipts stay on Midnight; they never held anyone’s answers.' : ''}
          </DialogDescription>
        </DialogHeader>
        {needsName && (
          <label className="space-y-1.5 text-sm">
            <span className="text-muted-foreground">Type the form’s name to confirm</span>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={form.title} autoFocus />
          </label>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Keep it
          </Button>
          <Button
            variant="destructive"
            disabled={!ready || trash.isPending}
            onClick={() => trash.mutate({ id: form.id, action: 'delete', from: 'trash' }, { onSuccess: () => (onOpenChange(false), toast('Deleted for good')) })}
          >
            {trash.isPending ? <Spinner /> : <Trash2Icon />}
            Delete forever
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NoForms() {
  const { start, startingId } = useStartFromTemplate(true);
  return (
    <Page>
      <PageHeader
        title="Forms"
        actions={
          <>
            <Button variant="ghost" asChild>
              <Link to="/forms" search={{ view: 'archived' }}>Archived</Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link to="/forms" search={{ view: 'trash' }}>Trash</Link>
            </Button>
            <Button asChild>
              <Link to="/forms/new">New form</Link>
            </Button>
          </>
        }
      />
      <p className="mb-6 text-[15px] text-muted-foreground">No forms yet. Start from one of these, or make your own.</p>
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
function EntryChip({ formId, entry, taken }: { formId: string; entry: NonNullable<FormSummary['entry']>; taken: number }) {
  if (entry.kind === 'first-come') {
    const left = Math.max(0, entry.limit - taken);
    return <span className="text-xs text-muted-foreground tabular-nums">{left === 0 ? `Full · ${entry.limit} spots` : `${left} of ${entry.limit} spots left`}</span>;
  }
  if (entry.drawn)
    return (
      // The result lives in Results (the Draw panel, with the public entries page one press further).
      <Link
        to="/forms/$formId"
        params={{ formId }}
        search={{ tab: 'results' }}
        className="relative z-10 inline-flex items-center gap-1 text-xs text-seal underline-offset-4 outline-none hover:underline focus-visible:underline"
      >
        <Seal variant="solid" className="size-3.5" /> Drawn · {entry.winners} {entry.winners === 1 ? 'winner' : 'winners'}
      </Link>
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
