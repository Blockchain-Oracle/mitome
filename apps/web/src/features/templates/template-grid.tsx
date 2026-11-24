// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Template cards: what the form hands out (spots or a draw), and what it checks.
import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { CheckIcon, TicketIcon } from 'lucide-react';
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
  return (
    // As many columns as fit at 280px or more, so cards never squeeze when the sidebar is open.
    <ul className={cn('grid gap-4', columns === 3 ? 'grid-cols-[repeat(auto-fill,minmax(min(100%,280px),1fr))]' : 'sm:grid-cols-2')}>
      {templates.map((t) => (
        <li key={t.id}>
          <TemplateCard template={t} onStart={() => start(t)} pending={startingId === t.id} disabled={startingId !== null} />
        </li>
      ))}
    </ul>
  );
}

/** A template card (after 21st.dev "Project Card"): its cover, what it hands out, what it is, what it checks. */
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
              <span className="inline-flex items-center gap-1.5 rounded-full bg-background/95 px-2.5 py-1 text-xs font-medium text-seal shadow-sm ring-1 ring-black/5">
                <Seal variant="solid" className="size-3.5" /> {t.spots}
              </span>
            )}
            {t.tickets && (
              <span title="Each spot gets a ticket for the door" className="inline-flex items-center gap-1.5 rounded-full bg-background/95 px-2.5 py-1 text-xs font-medium shadow-sm ring-1 ring-black/5">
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
