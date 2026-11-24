import { createFileRoute } from '@tanstack/react-router';
import { Door } from '@/features/tickets/door';

// A volunteer's door link: checks tickets in for one form, no account. The
// token in the link is the only credential; the form's team can turn it off.
export const Route = createFileRoute('/door/$token')({
  staticData: { title: 'Door', standalone: true },
  component: DoorLink,
});

function DoorLink() {
  const { token } = Route.useParams();
  return <Door access={{ kind: 'link', token }} />;
}
