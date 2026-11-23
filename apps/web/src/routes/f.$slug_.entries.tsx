import { createFileRoute } from '@tanstack/react-router';
import { EntriesPage } from '@/features/draw/entries-page';
import { FormMissing, FormPending, publicFormQuery } from '@/features/respond/queries';

// A form's public entries and its fair draw. Anyone can open it; no account.
export const Route = createFileRoute('/f/$slug_/entries')({
  staticData: { title: 'Entries', standalone: true },
  loader: async ({ context, params }) => {
    const form = await context.queryClient.ensureQueryData(publicFormQuery(params.slug));
    return { crumb: form.document.title, form };
  },
  pendingComponent: FormPending,
  errorComponent: FormMissing,
  component: EntriesRoute,
});

function EntriesRoute() {
  const { form } = Route.useLoaderData();
  return <EntriesPage form={form} />;
}
