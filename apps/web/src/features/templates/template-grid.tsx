// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Template cards: what the form hands out (spots or a draw), and what it checks.
import { useMemo, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { ArrowRightIcon, CheckIcon, EyeIcon, TicketIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@mitome/ui/components/dialog';
import { PreviewFrame, type Device } from '@/features/editor/preview-frame';
import { PreviewToolbar } from '@/features/editor/preview-dialog';
import { Badge } from '@mitome/ui/components/badge';
import { Seal } from '@mitome/ui/components/seal';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import { cn } from '@mitome/ui/lib/utils';
import { useCreateForm } from '@/features/forms/queries';
import { CHECK_LABELS, type Template } from './catalog';

/** Creates a form from a template and opens it in the editor (with the first-run tour when `tour`). */
export function useStartFromTemplate(tour = false) {
  const navigate = useNavigate();
  const create = useCreateForm();
  const [startingId, setStartingId] = useState<string | null>(null);
  const start = (t: Template) => {
    setStartingId(t.id);
    create.mutate(t.document(), {
      onSuccess: (form) => void navigate({ to: '/forms/$formId', params: { formId: form.id }, search: tour ? { tour: true } : {} }),
      onError: (err) => {
        setStartingId(null);
        toast.error(err.message);
      },
    });
  };
  return { start, startingId };
}

export function TemplateGrid({ templates, start, startingId, columns = 3 }: { templates: readonly Template[]; start: (t: Template) => void; startingId: string | null; columns?: 2 | 3 }) {
  const [previewing, setPreviewing] = useState<Template | null>(null);
  return (
    <>
      {/* As many columns as fit at 280px or more, so cards never squeeze when the sidebar is open. */}
      <ul className={cn('grid gap-4', columns === 3 ? 'grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))]' : 'sm:grid-cols-2')}>
        {templates.map((t) => (
          <li key={t.id} className="relative">
            <TemplateCard template={t} onStart={() => start(t)} pending={startingId === t.id} disabled={startingId !== null} />
            {t.id !== 'blank' && (
              <button
                type="button"
                onClick={() => setPreviewing(t)}
                disabled={startingId !== null}
                className="absolute top-3 right-3 inline-flex items-center gap-1.5 rounded-full bg-background dark:bg-accent/95 px-2.5 py-1 text-xs font-medium shadow-sm ring-1 ring-black/5 transition-colors outline-none hover:bg-background focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <EyeIcon className="size-3.5" /> Preview
              </button>
            )}
          </li>
        ))}
      </ul>
      <TemplatePreview template={previewing} onClose={() => setPreviewing(null)} onUse={(t) => start(t)} pending={startingId !== null} />
    </>
  );
}

/** A template as people would answer it (nothing is sent), with "Use this template" at hand. */
function TemplatePreview({ template: t, onClose, onUse, pending }: { template: Template | null; onClose: () => void; onUse: (t: Template) => void; pending: boolean }) {
  const [device, setDevice] = useState<Device>('desktop');
  const [run, setRun] = useState(0);
  const doc = useMemo(() => t?.document(), [t]);
  const stand = useMemo(() => ({ id: `template-${t?.id ?? ''}`, slug: 'preview', network: null, contractAddress: null }), [t]);
  return (
    <Dialog open={!!t} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="flex h-[calc(100svh-2rem)] max-h-none w-[calc(100vw-2rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none" showCloseButton>
        <div className="flex h-14 shrink-0 items-center gap-3 border-b px-4 pr-12">
          <DialogTitle className="min-w-0 truncate text-sm font-medium">{t?.name}</DialogTitle>
          <DialogDescription className="sr-only">How this template looks to people answering it. Nothing is sent.</DialogDescription>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <span className="hidden items-center gap-3 sm:flex">
              <PreviewToolbar device={device} onDevice={setDevice} onRestart={() => setRun((n) => n + 1)} />
            </span>
            <Button size="sm" onClick={() => t && onUse(t)} disabled={pending}>
              {pending ? <Spinner /> : <ArrowRightIcon />} Use this template
            </Button>
          </div>
        </div>
        <div className={cn('flex min-h-0 flex-1 items-center justify-center bg-muted/50', device === 'phone' && 'p-6')}>
          {t && doc && <PreviewFrame form={stand} doc={doc} device={device} run={run} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** A template card: its cover, what it hands out, what it is, what it checks. */
function TemplateCard({ template: t, onStart, pending, disabled }: { template: Template; onStart: () => void; pending: boolean; disabled: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onStart}
      className={cn(
        'group flex h-full w-full flex-col overflow-hidden rounded-xl border bg-card text-left transition-[box-shadow,transform] duration-200 outline-none',
        'hover:-translate-y-0.5 hover:shadow-window focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 disabled:hover:translate-y-0 motion-reduce:hover:translate-y-0',
      )}
    >
      <div className="relative aspect-[12/5] overflow-hidden border-b bg-chalk">
        {t.cover ? (
          <img src={t.cover} alt="" loading="lazy" className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04] motion-reduce:transition-none" />
        ) : (
          <span className="flex size-full items-center justify-center">
            <span className="flex size-11 items-center justify-center rounded-full border border-dashed border-border-strong bg-background text-muted-foreground">
              <t.icon className="size-5" />
            </span>
          </span>
        )}
        {(t.spots || t.tickets) && (
          <span className="absolute inset-x-3 bottom-3 flex flex-wrap gap-1.5">
            {t.spots && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-background dark:bg-accent/95 px-2.5 py-1 text-xs font-medium text-seal shadow-sm ring-1 ring-black/5">
                <Seal variant="solid" className="size-3.5" /> {t.spots}
              </span>
            )}
            {t.tickets && (
              <span title="Each spot gets a ticket for the door" className="inline-flex items-center gap-1.5 rounded-full bg-background dark:bg-accent/95 px-2.5 py-1 text-xs font-medium shadow-sm ring-1 ring-black/5">
                <TicketIcon className="size-3.5" /> Ticket
              </span>
            )}
          </span>
        )}
        {pending && (
          <span className="absolute inset-0 flex items-center justify-center bg-background/70">
            <Spinner className="size-5" />
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className="space-y-1">
          <h2 className="text-[15px] font-medium">{t.name}</h2>
          <p className="text-sm text-muted-foreground">{t.description}</p>
        </div>
        {t.checks.length > 0 && (
          <div className="mt-auto flex flex-wrap gap-1.5">
            {t.checks.map((c) => (
              <Badge key={c} variant="outline" className="gap-1 font-normal text-muted-foreground">
                <CheckIcon className="size-3" />
                {CHECK_LABELS[c]}
              </Badge>
            ))}
          </div>
        )}
      </div>
    </button>
  );
}
