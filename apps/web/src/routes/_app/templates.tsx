import { createFileRoute, Link } from '@tanstack/react-router';
import { cn } from '@mitome/ui/lib/utils';
import { Page, PageHeader } from '@/components/page';
import { CATEGORIES, TEMPLATES, type TemplateCategory } from '@/features/templates/catalog';
import { TemplateGrid, useStartFromTemplate } from '@/features/templates/template-grid';

export const Route = createFileRoute('/_app/templates')({
  // `category`: a filter that links (Home, docs) can land on.
  validateSearch: (s: Record<string, unknown>): { category?: TemplateCategory } => ({
    category: CATEGORIES.some((c) => c.id === s['category']) ? (s['category'] as TemplateCategory) : undefined,
  }),
  staticData: { title: 'Templates' },
  component: TemplatesPage,
});

function TemplatesPage() {
  const { start, startingId } = useStartFromTemplate();
  const { category } = Route.useSearch();
  const shown = category ? CATEGORIES.filter((c) => c.id === category) : CATEGORIES;
  const blank = TEMPLATES.filter((t) => t.category === null);
  return (
    <Page>
      <PageHeader title="Templates" description="Start from a form that already asks the right questions and checks the right things. You can change everything." />
      <nav aria-label="Template categories" className="-mx-1 mb-8 flex gap-1 overflow-x-auto px-1 pb-1 max-sm:pr-8 max-sm:[mask-image:linear-gradient(to_right,black_85%,transparent)]">
        <FilterLink label="All" active={!category} />
        {CATEGORIES.map((c) => (
          <FilterLink key={c.id} label={c.label} category={c.id} active={category === c.id} count={TEMPLATES.filter((t) => t.category === c.id).length} />
        ))}
      </nav>
      <div className="space-y-12">
        {shown.map((c) => (
          <section key={c.id} aria-labelledby={`cat-${c.id}`} className="space-y-4">
            <div className="space-y-1">
              <h2 id={`cat-${c.id}`} className="text-[19px] font-title tracking-tight">
                {c.label}
              </h2>
              <p className="text-sm text-muted-foreground">{c.description}</p>
            </div>
            <TemplateGrid templates={TEMPLATES.filter((t) => t.category === c.id)} start={start} startingId={startingId} />
          </section>
        ))}
        {!category && (
          <section aria-labelledby="cat-blank" className="space-y-4">
            <h2 id="cat-blank" className="text-[19px] font-title tracking-tight">
              Start from scratch
            </h2>
            <TemplateGrid templates={blank} start={start} startingId={startingId} />
          </section>
        )}
      </div>
    </Page>
  );
}

function FilterLink({ label, category, active, count }: { label: string; category?: TemplateCategory; active: boolean; count?: number }) {
  return (
    <Link
      to="/templates"
      search={category ? { category } : {}}
      replace
      aria-current={active ? 'page' : undefined}
      className={cn(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm transition-colors',
        active ? 'border-foreground bg-foreground text-background' : 'text-muted-foreground hover:border-foreground/30 hover:text-foreground',
      )}
    >
      {label}
      {count !== undefined && <span className={cn('tabular-nums', active ? 'text-background/70' : 'text-subtle-foreground')}>{count}</span>}
    </Link>
  );
}
