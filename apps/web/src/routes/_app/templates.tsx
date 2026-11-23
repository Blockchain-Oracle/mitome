import { useState } from 'react';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { CheckIcon } from 'lucide-react';
import { Badge } from '@mitome/ui/components/badge';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import { cn } from '@mitome/ui/lib/utils';
import { Page, PageHeader } from '@/components/page';
import { CHECK_LABELS, TEMPLATES, type Template } from '@/features/templates/catalog';
import { useCreateForm } from '@/features/forms/queries';

export const Route = createFileRoute('/_app/templates')({
  staticData: { title: 'Templates' },
  component: TemplatesPage,
});

function TemplatesPage() {
  const navigate = useNavigate();
  const create = useCreateForm();
  const [startingId, setStartingId] = useState<string | null>(null);

  const start = (t: Template) => {
    setStartingId(t.id);
    create.mutate(t.document(), {
      onSuccess: (form) => void navigate({ to: '/forms/$formId', params: { formId: form.id } }),
      onError: (err) => {
        setStartingId(null);
        toast.error(err.message);
      },
    });
  };

  return (
    <Page>
      <PageHeader title="Templates" description="Start a new form from one that already asks the right questions and checks the right things. You can change everything." />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TEMPLATES.map((t) => {
          const pending = startingId === t.id;
          return (
            <li key={t.id}>
              <button
                type="button"
                disabled={startingId !== null}
                onClick={() => start(t)}
                className={cn(
                  'flex h-full w-full flex-col gap-4 rounded-xl border bg-card p-5 text-left transition-[border-color,box-shadow] outline-none',
                  'hover:border-border-strong focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60',
                )}
              >
                <div className="flex size-9 items-center justify-center rounded-lg border bg-sidebar text-foreground">
                  {pending ? <Spinner className="size-4" /> : <t.icon className="size-4" />}
                </div>
                <div className="space-y-1">
                  <h2 className="text-[15px] font-medium">{t.name}</h2>
                  <p className="text-sm text-muted-foreground">{t.description}</p>
                </div>
                {t.checks.length > 0 && (
                  <div className="mt-auto flex flex-wrap gap-1.5">
                    {t.checks.map((c) => (
                      <Badge key={c} variant="outline" className="gap-1 font-normal text-muted-foreground">
                        <CheckIcon className="size-3 text-muted-foreground" />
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
    </Page>
  );
}
