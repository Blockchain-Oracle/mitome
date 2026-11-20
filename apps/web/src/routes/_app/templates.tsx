import { createFileRoute } from '@tanstack/react-router';
import { CheckIcon } from 'lucide-react';
import { Badge } from '@mitome/ui/components/badge';
import { Page, PageHeader } from '@/components/page';
import { CHECKS, TEMPLATES } from '@/features/templates/catalog';

export const Route = createFileRoute('/_app/templates')({
  staticData: { title: 'Templates' },
  component: TemplatesPage,
});

function TemplatesPage() {
  return (
    <Page>
      <PageHeader title="Templates" description="Start from a form that already asks the right questions and checks the right things." />
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TEMPLATES.map((t) => (
          <li key={t.id} className="flex flex-col gap-4 rounded-xl border bg-card p-5">
            <div className="flex size-9 items-center justify-center rounded-lg border bg-sidebar text-foreground">
              <t.icon className="size-4" />
            </div>
            <div className="space-y-1">
              <h2 className="text-[15px] font-medium">{t.name}</h2>
              <p className="text-sm text-muted-foreground">{t.description}</p>
            </div>
            {t.checks.length > 0 && (
              <div className="mt-auto flex flex-wrap gap-1.5">
                {t.checks.map((c) => (
                  <Badge key={c} variant="outline" className="gap-1 font-normal text-muted-foreground">
                    <CheckIcon className="size-3 text-verified" />
                    {CHECKS[c]}
                  </Badge>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Page>
  );
}
