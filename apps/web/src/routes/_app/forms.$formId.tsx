import { useEffect, useMemo, useState } from 'react';
import { Link, createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { AlertTriangleIcon, ArrowUpRightIcon, CheckIcon, ChevronRightIcon, CloudOffIcon, EyeIcon, HistoryIcon, Redo2Icon, RefreshCwIcon, RocketIcon, Undo2Icon } from 'lucide-react';
import { FormDocumentSchema } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Skeleton } from '@mitome/ui/components/skeleton';
import { Spinner } from '@mitome/ui/components/spinner';
import { formQuery } from '@/features/forms/queries';
import { FormStatusLabel } from '@/features/forms/status';
import { useDraft, type SaveState } from '@/features/editor/use-draft';
import { BlockList, type Selection } from '@/features/editor/block-list';
import { Canvas } from '@/features/editor/canvas';
import { Inspector } from '@/features/editor/inspector';
import { OverviewPanel } from '@/features/forms/overview-panel';
import { useAccountProviders } from '@/features/editor/providers';
import { PublishDialog } from '@/features/editor/publish-dialog';
import { PreviewDialog } from '@/features/editor/preview-dialog';
import { HistorySheet } from '@/features/editor/history-sheet';
import { SettingsPanel } from '@/features/editor/settings-panel';
import { SharePanel } from '@/features/editor/share-panel';
import { ResultsPanel } from '@/features/results/results-panel';
import { LogicPanel } from '@/features/editor/logic-panel';
import { ThemePanel } from '@/features/editor/theme-panel';
import { cn } from '@mitome/ui/lib/utils';

// Luma's event tabs, in Mitome's words. Ids stay as they were so old links still land.
const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'content', label: 'Questions' },
  { id: 'logic', label: 'Logic' },
  { id: 'theme', label: 'Design' },
  { id: 'share', label: 'Share' },
  { id: 'results', label: 'Responses' },
  { id: 'settings', label: 'Settings' },
] as const;
type Tab = (typeof TABS)[number]['id'];

/** Sample domains templates start with; publishing waits until they're replaced. */
const PLACEHOLDER_DOMAINS = new Set(['yourcompany.com', 'example.com']);

export const Route = createFileRoute('/_app/forms/$formId')({
  // `tab`: which part of the editor is open, so links (Home, the inbox) can land on it.
  // `tour`: the first-run tour, after onboarding's "Make your first form".
  validateSearch: (s: Record<string, unknown>): { tab?: Tab; tour?: boolean } => ({
    tab: TABS.some((t) => t.id === s['tab']) ? (s['tab'] as Tab) : undefined,
    tour: s['tour'] === true || s['tour'] === 'true' ? true : undefined,
  }),
  staticData: { title: 'Form' },
  loader: async ({ context, params }) => ({ crumb: (await context.queryClient.ensureQueryData(formQuery(params.formId))).title }),
  pendingComponent: EditorSkeleton,
  component: Editor,
});

function Editor() {
  const { formId } = Route.useParams();
  const { data: form } = useSuspenseQuery(formQuery(formId));
  const { doc, update, state, reload, flush, undo, redo, canUndo, canRedo } = useDraft(form);
  useUndoKeys(undo, redo);
  const firstSelection = (): Selection => (doc.welcome?.enabled ? { kind: 'welcome' } : doc.blocks[0] ? { kind: 'block', id: doc.blocks[0].id } : { kind: 'ending', id: doc.endings[0]!.id });
  const [chosen, setSelection] = useState<Selection>(firstSelection);
  // What's selected may disappear (deleted, or a restored version without it): fall back to the start.
  const selection: Selection =
    (chosen.kind === 'welcome' && doc.welcome) ||
    (chosen.kind === 'block' && doc.blocks.some((b) => b.id === chosen.id)) ||
    (chosen.kind === 'ending' && doc.endings.some((e) => e.id === chosen.id))
      ? chosen
      : firstSelection();
  const [publishing, setPublishing] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [history, setHistory] = useState(false);
  const navigate = Route.useNavigate();
  const tab: Tab = Route.useSearch({ select: (s) => s.tab }) ?? 'overview';
  const setTab = (t: Tab) => void navigate({ search: (prev) => ({ ...prev, tab: t }), replace: true });

  const providers = useAccountProviders();
  // Live validation: what would stop this form from publishing, by block.
  const problems = useMemo(() => {
    // A template's sample email domain is a reminder, not something to publish with.
    const placeholders = doc.blocks
      .filter((b) => b.type === 'verification' && b.check.kind === 'email' && b.check.mode === 'domain' && b.check.domains?.some((d) => PLACEHOLDER_DOMAINS.has(d)))
      .map((b) => ({ id: b.id, message: `${b.title || 'Email check'}: replace the sample domain with your team’s email domain` }));
    const unsupported = doc.blocks
      .filter((b) => b.type === 'verification' && b.check.kind === 'account' && b.check.providers.some((p) => !providers[p]))
      .map((b) => ({ id: b.id, message: `${b.title || 'Account check'}: that sign-in isn’t set up on this Mitome server` }));
    placeholders.push(...unsupported);
    if (doc.settings.event && !doc.settings.event.place?.trim()) placeholders.push({ id: 'form-event-place', message: 'Event: add where it happens (a venue, or “Online”) in Settings' });
    const result = FormDocumentSchema.safeParse(doc);
    if (result.success) return placeholders;
    return [...placeholders, ...result.error.issues.map((issue) => {
      const [root, at] = issue.path;
      const id = root === 'blocks' ? (typeof at === 'number' ? doc.blocks[at]?.id : String(at)) : undefined;
      return { id: id ?? `form-${issue.message}`, message: id ? `${doc.blocks.find((b) => b.id === id)?.title || 'A block'}: ${issue.message}` : issue.message };
    })];
  }, [doc, providers]);
  const problemIds = useMemo(() => new Set(problems.map((p) => p.id)), [problems]);
  // What people see now vs this draft: compared after defaults are filled in, so an untouched draft isn't "changed".
  const unpublished = useMemo(() => {
    if (!form.published) return false;
    const canon = (d: unknown) => JSON.stringify(FormDocumentSchema.safeParse(d).data ?? d);
    return canon(doc) !== canon(form.published);
  }, [doc, form.published]);
  const discard = () => form.published && update(() => form.published!);
  const noQuestions = doc.blocks.length === 0;

  return (
    <div className="flex h-full min-h-0 flex-col">
      {/* Luma's event header: where you are, the name, the actions, then the tabs. */}
      <div className="@container/bar shrink-0 border-b px-4 sm:px-6">
        <div className="mx-auto flex max-w-[992px] flex-col">
          <nav aria-label="Breadcrumb" className="flex items-center gap-1 pt-3 text-[13px] text-muted-foreground">
            <Link to="/forms" className="hover:text-foreground">Forms</Link>
            <ChevronRightIcon className="size-3.5" />
          </nav>
          <div className="flex items-center gap-2 @min-[560px]/bar:gap-3">
            <input
              aria-label="Form title"
              value={doc.title}
              onChange={(e) => update((d) => ({ ...d, title: e.target.value, welcome: d.welcome ? { ...d.welcome, title: d.welcome.title === d.title ? e.target.value : d.welcome.title } : d.welcome }))}
              className="-ml-1.5 w-0 min-w-24 flex-1 truncate rounded-md bg-transparent px-1.5 py-0.5 text-xl font-semibold tracking-[-0.01em] outline-none hover:bg-muted focus:bg-muted @min-[700px]/bar:text-2xl"
            />
            <FormStatusLabel status={form.status} network={form.network} opensAt={form.opensAt} closesAt={form.closesAt} className="hidden shrink-0 @min-[900px]/bar:inline-flex" />
            <SaveIndicator state={state} onReload={reload} />
            <div className="hidden shrink-0 items-center @min-[700px]/bar:flex">
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={undo} disabled={!canUndo} aria-label="Undo" title={`Undo (${MOD}Z)`}>
                <Undo2Icon />
              </Button>
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={redo} disabled={!canRedo} aria-label="Redo" title={`Redo (${MOD}⇧Z)`}>
                <Redo2Icon />
              </Button>
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground" onClick={() => setHistory(true)} aria-label="Version history" title="Version history">
                <HistoryIcon />
              </Button>
            </div>
            {form.contractAddress ? (
              <Button variant="outline" size="sm" className="shrink-0" asChild>
                <a href={`/f/${form.slug}`} target="_blank" rel="noreferrer" aria-label="Form page">
                  <span className="hidden @min-[700px]/bar:inline">Form page</span>
                  <ArrowUpRightIcon />
                </a>
              </Button>
            ) : (
              <Button variant="outline" size="sm" className="shrink-0" onClick={() => setPreviewing(true)} disabled={noQuestions} aria-label="Preview">
                <EyeIcon />
                <span className="hidden @min-[700px]/bar:inline">Preview</span>
              </Button>
            )}
            <Button
              data-tour="publish"
              size="sm"
              className="relative shrink-0"
              onClick={() => setPublishing(true)}
              disabled={form.status === 'publishing' || form.status === 'closed'}
              title={unpublished ? 'You have changes people can’t see yet' : undefined}
            >
              {unpublished && <span aria-label="Unpublished changes" className="absolute -top-1 -right-1 size-2.5 rounded-full bg-seal ring-2 ring-background" />}
              <RocketIcon />
              {form.contractAddress ? <><span className="hidden @min-[1100px]/bar:inline">Publish changes</span><span className="@min-[1100px]/bar:hidden">Publish</span></> : 'Publish'}
            </Button>
          </div>
          <nav className="-mb-px mt-2 flex gap-1 overflow-x-auto [scrollbar-width:none]" aria-label="Form sections">
            {TABS.map((t) => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                data-tour={`${t.id}-tab`}
                aria-current={tab === t.id ? 'page' : undefined}
                className={cn(
                  'shrink-0 border-b-2 border-transparent px-2 pt-1.5 pb-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground',
                  tab === t.id && 'border-foreground text-foreground',
                )}
              >
                {t.label}
                {t.id === 'results' && form.responses > 0 && <span className="ml-1.5 text-xs text-subtle-foreground tabular-nums">{form.responses}</span>}
              </button>
            ))}
          </nav>
        </div>
      </div>
      {tab === 'overview' && (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <OverviewPanel form={form} doc={doc} problems={problems} unpublished={unpublished} onTab={setTab} onPublish={() => setPublishing(true)} />
        </div>
      )}
      {tab === 'logic' && <LogicPanel doc={doc} update={update} link={`${window.location.origin}/f/${form.slug}`} />}
      {tab === 'theme' && <ThemePanel form={form} doc={doc} update={update} />}
      {tab === 'settings' && <SettingsPanel form={form} doc={doc} update={update} />}
      {tab === 'share' && <SharePanel form={form} unpublished={unpublished} onDiscard={discard} onPublish={() => setPublishing(true)} onSettings={() => setTab('settings')} />}
      {tab === 'results' && <ResultsPanel form={form} />}
      <div className={cn('flex min-h-0 flex-1', tab !== 'content' && 'hidden')}>
        <aside data-tour="outline" className="hidden w-56 shrink-0 border-r bg-sidebar/40 md:block xl:w-64">
          <BlockList doc={doc} selection={selection} onSelect={setSelection} update={update} problems={problemIds} />
        </aside>
        <main data-tour="canvas" className="min-w-0 flex-1">
          <Canvas doc={doc} selection={selection} update={update} />
        </main>
        <aside className="hidden w-72 shrink-0 overflow-y-auto border-l lg:block xl:w-80">
          <Inspector doc={doc} selection={selection} update={update} />
        </aside>
      </div>
      <PreviewDialog form={form} doc={doc} open={previewing} onOpenChange={setPreviewing} />
      <HistorySheet form={form} open={history} onOpenChange={setHistory} flush={flush} reload={reload} />
      <PublishDialog
        formId={form.id}
        deployedNetwork={form.contractAddress ? form.network : null}
        open={publishing}
        onOpenChange={setPublishing}
        flush={flush}
        onLive={() => undefined}
        onShare={() => setTab('share')}
        problems={[
          ...(noQuestions ? [{ id: 'empty', message: 'Add at least one question', onShow: () => setTab('content') }] : []),
          ...problems.map((p) => ({
            ...p,
            onShow: () => {
              if (doc.blocks.some((b) => b.id === p.id)) {
                setSelection({ kind: 'block', id: p.id });
                setTab('content');
              } else if (p.id === 'form-event-place') setTab('settings');
            },
          })),
        ]}
      />
    </div>
  );
}

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl+';

/**
 * ⌘Z / Ctrl+Z steps back through edits, ⇧⌘Z / Ctrl+Y forward. Inside a text field the browser's own undo
 * handles the typing, so only edits made elsewhere (adding, moving, deleting, toggles) go through here.
 */
function useUndoKeys(undo: () => void, redo: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      const t = e.target as HTMLElement | null;
      if (t?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      e.preventDefault();
      if (key === 'y' || e.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);
}

function SaveIndicator({ state, onReload }: { state: SaveState; onReload: () => void }) {
  if (state === 'conflict')
    return (
      <Button variant="outline" size="sm" onClick={onReload} className="shrink-0 text-warning" title="This form changed in another tab">
        <RefreshCwIcon />
        <span className="hidden @min-[700px]/bar:inline">Changed in another tab: load it</span>
        <span className="@min-[700px]/bar:hidden">Load latest</span>
      </Button>
    );
  const content = {
    saved: [<CheckIcon key="i" className="size-3.5" />, 'Saved'],
    unsaved: [null, 'Editing…'],
    saving: [<Spinner key="i" className="size-3.5" />, 'Saving…'],
    offline: [<CloudOffIcon key="i" className="size-3.5" />, 'Not saved, retrying'],
  }[state];
  return (
    <span className="hidden shrink-0 items-center gap-1.5 text-xs text-muted-foreground lg:inline-flex" aria-live="polite">
      {state === 'offline' && <AlertTriangleIcon className="size-3.5 text-warning" />}
      {content}
    </span>
  );
}

function EditorSkeleton() {
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center gap-3 border-b px-4">
        <Skeleton className="h-5 w-56" />
        <Skeleton className="ml-auto h-8 w-24" />
      </div>
      <div className="flex flex-1">
        <div className="hidden w-64 space-y-2 border-r p-3 md:block">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-8" />
          ))}
        </div>
        <div className="flex flex-1 items-center justify-center p-12">
          <div className="w-full max-w-[640px] space-y-4">
            <Skeleton className="h-8 w-3/4" />
            <Skeleton className="h-5 w-1/2" />
          </div>
        </div>
      </div>
    </div>
  );
}
