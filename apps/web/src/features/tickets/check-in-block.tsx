// This file is part of Mitome. SPDX-License-Identifier: Apache-2.0
// The Share tab's door: open check-in on this device or a phone, and door links
// for volunteers who don't have a Mitome account.
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Link } from '@tanstack/react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, CopyIcon, DoorOpenIcon, RocketIcon, ScanLineIcon, SettingsIcon, Trash2Icon } from 'lucide-react';
import { Badge } from '@mitome/ui/components/badge';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Spinner } from '@mitome/ui/components/spinner';
import { toast } from '@mitome/ui/components/sonner';
import { api, type FormDetail } from '@/lib/api';
import { timeAgo } from '@/lib/time';
import type { DoorState } from './door';

type DoorLink = { id: string; label: string; createdAt: string; revokedAt: string | null };

const qr = (text: string) => QRCode.toString(text, { type: 'svg', margin: 0, errorCorrectionLevel: 'M', color: { dark: '#171717', light: '#ffffff' } });

export function CheckInBlock({ form, onPublish, onSettings }: { form: FormDetail; onPublish: () => void; onSettings: () => void }) {
  if (!form.tickets) {
    const pending = form.draft.settings.tickets;
    return (
      <div className="flex flex-col items-start gap-3 rounded-xl border border-dashed p-5 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-muted-foreground">
          {pending ? 'Tickets are on in your changes. Publish them to start giving out tickets.' : 'Give each spot a ticket with a QR code, then scan them at the door from your phone.'}
        </p>
        {pending ? (
          <Button size="sm" onClick={onPublish}>
            <RocketIcon /> Publish
          </Button>
        ) : (
          <Button size="sm" variant="outline" onClick={onSettings}>
            <SettingsIcon /> Turn on tickets
          </Button>
        )}
      </div>
    );
  }
  return <Door form={form} />;
}

function Door({ form }: { form: FormDetail }) {
  const queryClient = useQueryClient();
  const key = ['door-admin', form.id];
  const door = useQuery({ queryKey: key, queryFn: () => api<DoorState & { doorLinks: DoorLink[] }>(`/api/forms/${form.id}/door`) });
  const checkInUrl = `${window.location.origin}/check-in/${form.id}`;
  const [svg, setSvg] = useState('');
  useEffect(() => void qr(checkInUrl).then(setSvg), [checkInUrl]);
  const [label, setLabel] = useState('');
  const [made, setMade] = useState<{ url: string; svg: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const create = useMutation({
    mutationFn: () => api<{ link: DoorLink; token: string }>(`/api/forms/${form.id}/door-links`, { body: { label: label.trim() } }),
    onSuccess: async ({ token }) => {
      const url = `${window.location.origin}/door/${token}`;
      setMade({ url, svg: await qr(url) });
      setLabel('');
      void queryClient.invalidateQueries({ queryKey: key });
    },
    onError: (err) => toast.error(err.message),
  });
  const revoke = useMutation({
    mutationFn: (id: string) => api(`/api/forms/${form.id}/door-links/${id}`, { method: 'PATCH', body: { revoked: true } }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/forms/${form.id}/door-links/${id}`, { method: 'DELETE' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: key }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-5 rounded-xl border p-5 sm:flex-row sm:items-center">
        <div className="size-28 shrink-0 rounded-lg border bg-white p-2" aria-label="QR code that opens check-in on a phone" dangerouslySetInnerHTML={{ __html: svg }} />
        <div className="min-w-0 space-y-3">
          <div className="space-y-1">
            <p className="font-medium">Scan tickets with your phone</p>
            <p className="text-sm text-muted-foreground">
              Point your phone’s camera here to open check-in there (sign in on it if asked; a guest workspace can’t, so give that phone a door link below).{' '}
              {door.data && (
                <span className="text-foreground">
                  {door.data.checkIns.length} of {door.data.holders} in so far.
                </span>
              )}
            </p>
          </div>
          <Button asChild size="sm">
            <Link to="/check-in/$formId" params={{ formId: form.id }}>
              <ScanLineIcon /> Open check-in here
            </Link>
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        <div className="space-y-1">
          <p className="flex items-center gap-2 text-sm font-medium">
            <DoorOpenIcon className="size-4" /> Door links for volunteers
          </p>
          <p className="text-sm text-muted-foreground">For people at the door without a Mitome account. A link checks tickets in for this form only, and you can turn it off any time.</p>
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (label.trim()) create.mutate();
          }}
        >
          <Input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder="Who it’s for, e.g. “Front door, Aiko”" aria-label="Door link name" />
          <Button type="submit" variant="outline" disabled={!label.trim() || create.isPending}>
            {create.isPending && <Spinner />} Make a link
          </Button>
        </form>
        {made && (
          <div className="flex flex-col gap-4 rounded-xl bg-muted/50 p-4 sm:flex-row sm:items-center">
            <div className="size-24 shrink-0 rounded-lg bg-white p-2 ring-1 ring-border" dangerouslySetInnerHTML={{ __html: made.svg }} />
            <div className="min-w-0 space-y-2">
              <p className="text-sm">Send this to your volunteer. It’s shown once; make a new one if it’s lost.</p>
              <div className="flex min-w-0 items-center gap-2">
                <code className="min-w-0 truncate rounded bg-background px-2 py-1 font-mono text-xs ring-1 ring-border">{made.url}</code>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Copy door link"
                  onClick={() => {
                    void navigator.clipboard.writeText(made.url);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? <CheckIcon /> : <CopyIcon />}
                </Button>
              </div>
            </div>
          </div>
        )}
        {door.data && door.data.doorLinks.length > 0 && (
          <ul className="divide-y rounded-xl border">
            {door.data.doorLinks.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    <span className="truncate font-medium">{l.label}</span>
                    {l.revokedAt && <Badge variant="outline">Off</Badge>}
                  </span>
                  <span className="block text-xs text-muted-foreground">Made {timeAgo(l.createdAt)}</span>
                </span>
                {l.revokedAt ? (
                  <Button variant="ghost" size="sm" onClick={() => remove.mutate(l.id)} disabled={remove.isPending}>
                    <Trash2Icon /> Delete
                  </Button>
                ) : (
                  <Button variant="outline" size="sm" onClick={() => revoke.mutate(l.id)} disabled={revoke.isPending}>
                    Turn off
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
