import { Link, createFileRoute } from '@tanstack/react-router';
import { PlusIcon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@mitome/ui/components/empty';
import { MitomeMark } from '@mitome/ui/components/mitome-mark';
import { Page, PageHeader } from '@/components/page';

export const Route = createFileRoute('/_app/forms/')({
  staticData: { title: 'Forms' },
  component: FormsPage,
});

function FormsPage() {
  return (
    <Page>
      <PageHeader title="Forms" />
      <Empty className="min-h-[420px] border bg-sidebar/60">
        <EmptyHeader>
          <EmptyMedia className="mb-3 [--mark-cut:var(--background)]">
            <MitomeMark className="size-10" />
          </EmptyMedia>
          <EmptyTitle className="text-base font-title tracking-tight">No forms yet</EmptyTitle>
          <EmptyDescription>
            Make a form that can check someone’s age, country or that they’re a real person, without ever collecting
            their documents.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild>
            <Link to="/templates">
              <PlusIcon />
              New form
            </Link>
          </Button>
        </EmptyContent>
      </Empty>
    </Page>
  );
}
