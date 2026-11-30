import { useCallback, useMemo, useState } from 'react';
import { useRouteContext } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArchiveIcon, DownloadIcon, InboxIcon, RotateCcwIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@mitome/ui/components/empty';
import { Skeleton } from '@mitome/ui/components/skeleton';
import { Switch } from '@mitome/ui/components/switch';
import { cn } from '@mitome/ui/lib/utils';
import { api, type FormDetail } from '@/lib/api';
import { publicFormQuery } from '@/features/respond/queries';
import { downloadCsv, toCsv } from './csv';
import { IntegrityBadge } from './integrity';
import { ResponseSheet } from './response-sheet';
import { ResponsesView } from './responses-view';
import { SummaryView } from './summary-view';
import { GuestsView } from './guests-view';
import { DrawPanel } from '@/features/draw/draw-panel';
import { AnnouncementsPanel } from '@/features/inbox/announcements-panel';
import { resultKeys, useResults, type Response } from './use-results';

type View = 'summary' | 'responses' | 'guests';

/**
 * What people answered, opened in this browser and checked against Midnight.
 * Answers are labelled with the published form (what people saw), not the draft.
 */
export function ResultsPanel({ form }: { form: FormDetail }) {
  const { keys } = useRouteContext({ from: '/_app' });
  const published = useQuery({ ...publicFormQuery(form.slug), enabled: !!form.contractAddress });
  const doc = published.data?.document ?? form.draft;
  const queryClient = useQueryClient();
  const results = useResults(form, keys.boxSecretKey);
  const [view, setView] = useState<View>('summary');
  const [showArchived, setShowArchived] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const shown = useMemo(() => results.responses.filter((r) => showArchived || !r.submission.archived), [results.responses, showArchived]);
  const payloads = useMemo(() => shown.flatMap((r) => (r.payload ? [r.payload] : [])), [shown]);
  const open = results.responses.find((r) => r.submission.id === openId) ?? null;
  const archivedCount = results.responses.filter((r) => r.submission.archived).length;
  const seconds = payloads.map((p) => p.seconds).filter((s): s is number => s !== undefined);
  // Forms that hand out spots get a guest list: who holds one, won, claimed, came in.
  const hasGuests = Boolean(doc.settings.tickets || doc.settings.draw || doc.settings.event || doc.settings.responseLimit);
  const medianSeconds = seconds.length ? seconds.sort((a, b) => a - b)[Math.floor(seconds.length / 2)]! : null;

  const update = useCallback(
    async (r: Response, patch: { starred?: boolean; archived?: boolean }) => {
      await api(`/api/forms/${form.id}/submissions/${r.submission.id}`, { method: 'PATCH', body: patch });
      await queryClient.invalidateQueries({ queryKey: resultKeys.submissions(form.id) });
    },
    [form.id, queryClient],
  );
  const star = useCallback((r: Response, starred: boolean) => void update(r, { starred }), [update]);

  if (!form.contractAddress)
    return (
      <Empty className="flex-1">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <InboxIcon />
          </EmptyMedia>
          <EmptyTitle>No results yet</EmptyTitle>
          <EmptyDescription>Publish the form to start collecting answers.</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto bg-sidebar/40 p-4 md:p-6">
      {published.data?.draw && <DrawPanel form={form} publicDraw={published.data.draw} />}
      <div className="mx-auto flex w-full max-w-[992px] flex-wrap items-end gap-x-10 gap-y-4">
        <Stat label="Responses" value={results.loading && !results.responses.length ? null : String(results.integrity.verified)} />
        <Stat label="Recorded on Midnight" value={results.chain ? results.chain.count : null} />
        {medianSeconds !== null && <Stat label="Typical time to answer" value={medianSeconds < 90 ? `${medianSeconds} s` : `${Math.round(medianSeconds / 60)} min`} />}
        <div className="ml-auto flex items-center gap-2">
          <IntegrityBadge s={results.integrity} />
          <Button variant="outline" size="sm" disabled={!shown.length} onClick={() => downloadCsv(`${doc.title.replace(/[^\w-]+/g, '-').toLowerCase()}-responses.csv`, toCsv(doc, shown))}>
            <DownloadIcon />
            Export CSV
          </Button>
        </div>
      </div>

      <AnnouncementsPanel form={{ ...form, contractAddress: form.contractAddress }} limited={Boolean(doc.settings.draw || doc.settings.responseLimit)} />

      <div className="mx-auto flex w-full max-w-[992px] items-center gap-3">
        <nav className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5" aria-label="Results views">
          {(hasGuests ? (['summary', 'responses', 'guests'] as const) : (['summary', 'responses'] as const)).map((v) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-current={view === v}
              className={cn('rounded-md px-3 py-1 text-sm text-muted-foreground transition-colors hover:text-foreground', view === v && 'bg-background dark:bg-accent font-medium text-foreground shadow-sm')}
            >
              {v === 'summary' ? 'Summary' : v === 'responses' ? 'Responses' : 'Guests'}
            </button>
          ))}
        </nav>
        {archivedCount > 0 && (
          <label className="ml-auto flex items-center gap-2 text-sm text-muted-foreground">
            <ArchiveIcon className="size-4" />
            Show {archivedCount} archived
            <Switch checked={showArchived} onCheckedChange={setShowArchived} />
          </label>
        )}
      </div>

      {results.error ? (
        <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-4 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <span>{results.error.message}</span>
          <Button variant="outline" size="sm" onClick={() => void results.refetch()}>
            <RotateCcwIcon />
            Try again
          </Button>
        </div>
      ) : results.loading && !results.responses.length ? (
        <div className="mx-auto w-full max-w-3xl space-y-4">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : results.responses.length === 0 ? (
        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <InboxIcon />
            </EmptyMedia>
            <EmptyTitle>No answers yet</EmptyTitle>
            <EmptyDescription>Share the form; answers appear here as they’re recorded on Midnight.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : view === 'guests' && hasGuests ? (
        <GuestsView doc={doc} formId={form.id} responses={shown} />
      ) : view === 'summary' ? (
        <SummaryView doc={doc} payloads={payloads} />
      ) : (
        <div className="mx-auto flex min-h-[420px] w-full max-w-[992px] flex-1 flex-col">
          <ResponsesView doc={doc} responses={shown} onOpen={(r) => setOpenId(r.submission.id)} onStar={star} />
        </div>
      )}

      <ResponseSheet
        doc={doc}
        formId={form.id}
        contractAddress={form.contractAddress}
        secretKey={keys.boxSecretKey}
        response={open}
        onClose={() => setOpenId(null)}
        onStar={star}
        onArchive={(r, archived) => void update(r, { archived })}
      />
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="space-y-0.5">
      {value === null ? <Skeleton className="h-8 w-14" /> : <p className="text-3xl font-title tracking-tight tabular-nums">{value}</p>}
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>
  );
}
