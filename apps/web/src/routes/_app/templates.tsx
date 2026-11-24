import { createFileRoute } from '@tanstack/react-router';
import { Page, PageHeader } from '@/components/page';
import { TEMPLATES } from '@/features/templates/catalog';
import { TemplateGrid, useStartFromTemplate } from '@/features/templates/template-grid';

export const Route = createFileRoute('/_app/templates')({
  staticData: { title: 'Templates' },
  component: TemplatesPage,
});

function TemplatesPage() {
  const { start, startingId } = useStartFromTemplate();
  const fair = TEMPLATES.filter((t) => t.fair);
  const other = TEMPLATES.filter((t) => !t.fair);
  return (
    <Page>
      <PageHeader title="Templates" description="Start from a form that already asks the right questions and checks the right things. You can change everything." />
      <section className="space-y-3">
        <div>
          <h2 className="text-base font-title tracking-tight">Limited spots</h2>
          <p className="text-sm text-muted-foreground">Tickets, drops, seats and invites: one real person, one entry, handed out first come or by a draw nobody can rig.</p>
        </div>
        <TemplateGrid templates={fair} start={start} startingId={startingId} />
      </section>
      <section className="mt-10 space-y-3">
        <h2 className="text-base font-title tracking-tight">Other forms</h2>
        <TemplateGrid templates={other} start={start} startingId={startingId} />
      </section>
    </Page>
  );
}
