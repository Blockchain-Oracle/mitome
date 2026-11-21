import { createFileRoute } from '@tanstack/react-router';
import { FormPage } from '@/features/respond/form-page';
import { FormMissing, FormPending, publicFormQuery } from '@/features/respond/queries';

// The form people fill in. No account, no wallet; outside the owner app.
export const Route = createFileRoute('/f/$slug')({
  staticData: { title: 'Form', standalone: true },
  loader: async ({ context, params }) => {
    const form = await context.queryClient.ensureQueryData(publicFormQuery(params.slug));
    return { crumb: form.document.title, form };
  },
  pendingComponent: FormPending,
  errorComponent: FormMissing,
  component: RespondPage,
});

function RespondPage() {
  const { form } = Route.useLoaderData();
  return <FormPage key={form.id} form={form} />;
}
