import { createFileRoute } from '@tanstack/react-router';
import { FormPage } from '@/features/respond/form-page';
import { FormMissing, FormPending, publicFormQuery } from '@/features/respond/queries';

// The same form inside another site's page (embed.js puts it in an iframe).
// It tells the host page when it's ready, its height and when an answer was
// sent; answers themselves never leave the frame unsealed.
export const Route = createFileRoute('/embed/$slug')({
  staticData: { title: 'Form', standalone: true },
  loader: async ({ context, params }) => {
    const form = await context.queryClient.ensureQueryData(publicFormQuery(params.slug));
    return { crumb: form.document.title, form };
  },
  pendingComponent: FormPending,
  errorComponent: FormMissing,
  component: EmbedPage,
});

function EmbedPage() {
  const { form } = Route.useLoaderData();
  return <FormPage key={form.id} form={form} embedded />;
}
