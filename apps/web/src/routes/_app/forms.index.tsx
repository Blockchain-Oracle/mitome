import { useMemo, useState } from 'react';
import { Link, createFileRoute, useNavigate } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { ArchiveIcon, CopyIcon, MoreHorizontalIcon, PlusIcon, SearchIcon, ShieldCheckIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@mitome/ui/components/empty';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@mitome/ui/components/dropdown-menu';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@mitome/ui/components/input-group';
import { Skeleton } from '@mitome/ui/components/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@mitome/ui/components/tooltip';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { toast } from '@mitome/ui/components/sonner';
import { Page, PageHeader } from '@/components/page';
import { formsQuery, useArchiveForm, useDuplicateForm } from '@/features/forms/queries';
import { FormStatusLabel } from '@/features/forms/status';
import { CHECK_LABELS } from '@/features/templates/catalog';
import { timeAgo } from '@/lib/time';
import type { FormSummary } from '@/lib/api';

export const Route = createFileRoute('/_app/forms/')({
  staticData: { title: 'Forms' },
  loader: ({ context }) => context.queryClient.ensureQueryData(formsQuery()),
  pendingComponent: FormsSkeleton,
  component: FormsPage,
});

function FormsPage() {
  const { data: forms } = useSuspenseQuery(formsQuery());
  const [search, setSearch] = useState('');
  const shown = useMemo(() => forms.filter((f) => f.title.toLowerCase().includes(search.trim().toLowerCase())), [forms, search]);

  if (forms.length === 0) return <NoForms />;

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
      <InputGroup className="mb-4 max-w-sm">
        <InputGroupAddon>
          <SearchIcon />
        </InputGroupAddon>
        <InputGroupInput placeholder="Search forms" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search forms" />
      </InputGroup>
      <div className="overflow-hidden rounded-xl border bg-card">
        {shown.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-muted-foreground">No forms match “{search}”.</p>
        ) : (
          <ul className="divide-y">
            {shown.map((f) => (
              <FormRow key={f.id} form={f} />
            ))}
          </ul>
        )}
      </div>
    </Page>
  );
}

function FormRow({ form }: { form: FormSummary }) {
  const navigate = useNavigate();
  const duplicate = useDuplicateForm();
  const archive = useArchiveForm();
  return (
    <li className="group relative flex items-center gap-4 px-5 py-4 transition-colors hover:bg-muted/50">
      <div className="min-w-0 flex-1">
        <Link to="/forms/$formId" params={{ formId: form.id }} className="block truncate text-[15px] font-medium outline-none after:absolute after:inset-0 focus-visible:underline">
          {form.title}
        </Link>
        <div className="mt-1 flex items-center gap-3">
          <FormStatusLabel status={form.status} />
          <span className="text-xs text-subtle-foreground">Edited {timeAgo(form.updatedAt)}</span>
        </div>
      </div>
      {form.checks.length > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="relative z-10 hidden items-center gap-1 text-xs text-muted-foreground sm:inline-flex">
              <ShieldCheckIcon className="size-3.5 text-verified" />
              {form.checks.length} {form.checks.length === 1 ? 'check' : 'checks'}
            </span>
          </TooltipTrigger>
          <TooltipContent>{form.checks.map((c) => CHECK_LABELS[c]).join(' · ')}</TooltipContent>
        </Tooltip>
      )}
      <div className="w-24 text-right text-sm tabular-nums">
        {form.responses}
        <span className="ml-1 text-xs text-subtle-foreground">{form.responses === 1 ? 'answer' : 'answers'}</span>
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
          <DropdownMenuItem
            onSelect={() =>
              archive.mutate(
                { id: form.id, archive: true },
                { onSuccess: () => toast('Form archived', { action: { label: 'Undo', onClick: () => archive.mutate({ id: form.id, archive: false }) } }) },
              )
            }
          >
            <ArchiveIcon />
            Archive
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function NoForms() {
  return (
    <Page>
      <PageHeader title="Forms" />
      <Empty className="min-h-[420px] border bg-sidebar/60">
        <EmptyHeader>
          <EmptyMedia className="mb-3 [--mark-cut:var(--background)]">
            <MitomeMark className="size-10" />
          </EmptyMedia>
          <EmptyTitle className="text-base font-title tracking-tight">No forms yet</EmptyTitle>
          <EmptyDescription>
            Make a form that can check someone’s age, country or that they’re a real person, without ever collecting their documents.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild>
            <Link to="/templates">
              <PlusIcon />
              New form
            </Link>
          </Button>
        </EmptyContent>
      </Empty>
    </Page>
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
