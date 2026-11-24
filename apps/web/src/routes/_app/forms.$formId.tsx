import { useEffect, useMemo, useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { AlertTriangleIcon, CheckIcon, CloudOffIcon, EyeIcon, HistoryIcon, Redo2Icon, RefreshCwIcon, RocketIcon, Undo2Icon } from 'lucide-react';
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
import { EditorTour, tourSeen } from '@/features/editor/tour';
import { useFoldSidebar } from '@/components/shell/sidebar-fold';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@mitome/ui/components/select';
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

const TABS = [
  { id: 'content', label: 'Content' },
  { id: 'logic', label: 'Logic' },
  { id: 'theme', label: 'Theme' },
  { id: 'settings', label: 'Settings' },
  { id: 'share', label: 'Share' },
  { id: 'results', label: 'Results' },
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
  useFoldSidebar();
  const tab: Tab = Route.useSearch({ select: (s) => s.tab }) ?? (form.contractAddress ? 'share' : 'content');
  const setTab = (t: Tab) => void navigate({ search: (prev) => ({ ...prev, tab: t }), replace: true });
  // First form after onboarding: a short tour, once per browser.
  const touring = Route.useSearch({ select: (s) => s.tour === true }) && !tourSeen();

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
      {/* Sized by the bar's own width (sidebar open or folded), so nothing is ever cut off its end. */}
      <div className="@container/bar flex h-14 shrink-0 items-center gap-2 border-b px-3 @min-[560px]/bar:gap-3 @min-[560px]/bar:px-4">
        <input
          aria-label="Form title"
          value={doc.title}
          onChange={(e) => update((d) => ({ ...d, title: e.target.value, welcome: d.welcome ? { ...d.welcome, title: d.welcome.title === d.title ? e.target.value : d.welcome.title } : d.welcome }))}
          className="w-0 min-w-16 flex-1 truncate rounded-md @min-[560px]/bar:min-w-28 bg-transparent px-1.5 py-1 text-[15px] font-medium outline-none hover:bg-muted focus:bg-muted"
        />
        {/* Narrow windows: a picker, so no section is ever cut off the end of the bar. */}
        <Select value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <SelectTrigger size="sm" className="w-28 shrink-0 @min-[560px]/bar:w-32 @min-[900px]/bar:hidden" aria-label="Editor section">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {TABS.map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <nav className="hidden shrink-0 items-center gap-0.5 rounded-lg bg-muted p-0.5 @min-[900px]/bar:flex" aria-label="Editor sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              data-tour={`${t.id}-tab`}
              aria-current={tab === t.id}
              className={cn('shrink-0 rounded-md px-3 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground', tab === t.id && 'bg-background font-medium text-foreground shadow-sm')}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <FormStatusLabel status={form.status} network={form.network} opensAt={form.opensAt} closesAt={form.closesAt} className="hidden shrink-0 @min-[1060px]/bar:inline-flex" />
        <SaveIndicator state={state} onReload={reload} />
        <div className="hidden shrink-0 items-center @min-[700px]/bar:flex">
          <Button variant="ghost" size="icon" className="text-muted-foreground" onClick={undo} disabled={!canUndo} aria-label="Undo" title={`Undo (${MOD}Z)`}>
            <Undo2Icon />
          </Button>
          <Button variant="ghost" size="icon" className="text-muted-foreground" onClick={redo} disabled={!canRedo} aria-label="Redo" title={`Redo (${MOD}⇧Z)`}>
            <Redo2Icon />
          </Button>
        </div>
        {/* Phones: no room for history; it's on any wider screen. */}
        <Button variant="ghost" size="icon" className="hidden shrink-0 text-muted-foreground @min-[560px]/bar:inline-flex" onClick={() => setHistory(true)} aria-label="Version history" title="Version history">
          <HistoryIcon />
        </Button>
        <Button variant="outline" className="shrink-0" onClick={() => setPreviewing(true)} disabled={noQuestions} aria-label="Preview">
          <EyeIcon />
          <span className="hidden @min-[1060px]/bar:inline">Preview</span>
        </Button>
        <Button
          data-tour="publish"
          className="relative shrink-0"
          onClick={() => setPublishing(true)}
          disabled={form.status === 'publishing' || form.status === 'closed'}
          title={unpublished ? 'You have changes people can’t see yet' : undefined}
        >
          {unpublished && <span aria-label="Unpublished changes" className="absolute -top-1 -right-1 size-2.5 rounded-full bg-seal ring-2 ring-background" />}
          <RocketIcon />
          {/* The long label only once the section tabs and the status fit beside it (a 1024 px window cut it off). */}
          {form.contractAddress ? <><span className="hidden @min-[1100px]/bar:inline">Publish changes</span><span className="@min-[1100px]/bar:hidden">Publish</span></> : 'Publish'}
        </Button>
      </div>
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
      {touring && tab === 'content' && <EditorTour onDone={() => void navigate({ search: (prev) => ({ ...prev, tour: undefined }), replace: true })} />}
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
          ...(noQuestions ? [{ id: 'empty', message: 'Add at least one question', onShow: () => undefined }] : []),
          ...problems.map((p) => ({ ...p, onShow: () => doc.blocks.some((b) => b.id === p.id) && setSelection({ kind: 'block', id: p.id }) })),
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
