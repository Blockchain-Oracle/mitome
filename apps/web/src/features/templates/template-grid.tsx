// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// Template cards: what the form hands out (spots or a draw), and what it checks.
import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { CheckIcon } from 'lucide-react';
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
    <ul className={cn('grid gap-3 sm:grid-cols-2', columns === 3 && 'lg:grid-cols-3')}>
      {templates.map((t) => {
        const pending = startingId === t.id;
        return (
          <li key={t.id}>
            <button
              type="button"
              disabled={startingId !== null}
              onClick={() => start(t)}
              className={cn(
                'group flex h-full w-full flex-col gap-4 rounded-2xl bg-card p-5 text-left ring-1 ring-foreground/[0.07] transition-[box-shadow,transform] duration-200 outline-none',
                'hover:-translate-y-0.5 hover:shadow-window focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 disabled:hover:translate-y-0',
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="flex size-10 items-center justify-center rounded-xl bg-muted text-foreground">
                  {pending ? <Spinner className="size-4" /> : <t.icon className="size-[18px]" />}
                </span>
                {t.spots && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-seal-soft px-2.5 py-1 text-xs font-medium text-seal">
                    <Seal variant="solid" className="size-3.5" /> {t.spots}
                  </span>
                )}
              </div>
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
            </button>
          </li>
        );
      })}
    </ul>
  );
}
