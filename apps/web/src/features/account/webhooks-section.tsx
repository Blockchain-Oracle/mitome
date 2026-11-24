import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckIcon, ChevronRightIcon, CopyIcon, DownloadIcon, KeyRoundIcon, PlusIcon, SendIcon, Trash2Icon, WebhookIcon, XIcon } from 'lucide-react';
import { useRouteContext } from '@tanstack/react-router';
import { boxPublicKey, toBase64Url, toHex } from '@mitome/crypto';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@mitome/ui/components/dialog';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@mitome/ui/components/select';
import { Spinner } from '@mitome/ui/components/spinner';
import { Switch } from '@mitome/ui/components/switch';
import { cn } from '@mitome/ui/lib/utils';
import { api, ApiError } from '@/lib/api';
import { formsQuery } from '@/features/forms/queries';

interface Webhook {
  id: string;
  url: string;
  formId: string | null;
  enabled: boolean;
  createdAt: string;
}
interface Delivery {
  id: string;
  event: string;
  status: 'pending' | 'delivered' | 'failed';
  attempts: number;
  responseStatus: number | null;
  lastError: string | null;
  createdAt: string;
}

const webhooksQuery = { queryKey: ['webhooks'] as const, queryFn: () => api<{ webhooks: Webhook[] }>('/api/webhooks').then((r) => r.webhooks) };
const ALL_FORMS = 'all';

/**
 * Webhooks: Mitome posts each recorded answer to your server, still sealed,
 * signed the Standard Webhooks way. Only your team's keys can open it.
 */
export function WebhooksSection() {
  const queryClient = useQueryClient();
  const { data: hooks, isPending } = useQuery(webhooksQuery);
  const { data: forms } = useQuery(formsQuery());
  const [url, setUrl] = useState('');
  const [formId, setFormId] = useState(ALL_FORMS);
  const [secret, setSecret] = useState<{ id: string; secret: string } | null>(null);
  const [error, setError] = useState<string | undefined>();
  const refresh = () => queryClient.invalidateQueries({ queryKey: webhooksQuery.queryKey });
  const onError = (err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');

  const add = useMutation({
    mutationFn: () => api<{ webhook: { id: string; secret: string } }>('/api/webhooks', { body: { url: url.trim(), formId: formId === ALL_FORMS ? undefined : formId } }),
    onSuccess: ({ webhook }) => {
      setSecret({ id: webhook.id, secret: webhook.secret });
      setUrl('');
      setError(undefined);
      void refresh();
    },
    onError,
  });
  const toggle = useMutation({ mutationFn: (h: Webhook) => api(`/api/webhooks/${h.id}`, { method: 'PATCH', body: { enabled: !h.enabled } }), onSuccess: refresh, onError });
  const remove = useMutation({ mutationFn: (id: string) => api(`/api/webhooks/${id}`, { method: 'DELETE' }), onSuccess: refresh, onError });

  const formTitle = (id: string | null) => (id ? (forms?.find((f) => f.id === id)?.title ?? 'A form') : 'All forms');

  return (
    // A container: the add row stacks whenever its column is narrow, whatever the window size.
    <div className="@container max-w-2xl space-y-4">
      <form
        className="flex flex-col gap-2 @lg:flex-row"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          add.mutate();
        }}
      >
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/mitome-webhook" aria-label="Webhook URL" className="flex-1" />
        <Select value={formId} onValueChange={setFormId}>
          <SelectTrigger className="@lg:w-48" aria-label="Which forms">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_FORMS}>All forms</SelectItem>
            {forms?.map((f) => (
              <SelectItem key={f.id} value={f.id}>
                {f.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button type="submit" disabled={!url.trim() || add.isPending}>
          {add.isPending ? <Spinner /> : <PlusIcon />}
          Add
        </Button>
      </form>
      {error && <p className="text-sm text-destructive">{error}</p>}

      {secret && <SecretOnce secret={secret.secret} onDone={() => setSecret(null)} />}

      {isPending ? (
        <Spinner />
      ) : hooks?.length ? (
        <ul className="divide-y rounded-xl border">
          {hooks.map((h) => (
            <WebhookRow key={h.id} hook={h} scope={formTitle(h.formId)} onToggle={() => toggle.mutate(h)} onRemove={() => remove.mutate(h.id)} />
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <WebhookIcon className="size-4" />
          No webhooks yet. Answers arrive sealed; your server opens them with your exported answer key.
        </p>
      )}
      <ExportKey />
    </div>
  );
}

/**
 * Your answer key (the X25519 key every form's answers are sealed to for you), as a file your
 * server can use to open webhook payloads. Anyone holding it can read those answers.
 */
function ExportKey() {
  const { keys, me } = useRouteContext({ from: '/_app' });
  const [open, setOpen] = useState(false);
  const download = () => {
    const file = {
      type: 'mitome-answer-key',
      version: 1,
      account: me.user.email,
      publicKey: toHex(boxPublicKey(keys.boxSecretKey)),
      secretKey: toBase64Url(keys.boxSecretKey),
      note: 'Opens answers sealed to this account. Keep it in your server’s secret store; anyone with it can read those answers.',
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: 'mitome-answer-key.json' }).click();
    URL.revokeObjectURL(url);
    setOpen(false);
  };
  return (
    <div className="flex items-start gap-3 rounded-xl border p-4">
      <KeyRoundIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-sm font-medium">Open answers on your server</p>
        <p className="text-xs text-muted-foreground">
          Webhooks carry each answer still sealed. Export your answer key and give it to the server that receives them; the docs have a ready receiver that checks the signature and opens the answer.
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <DownloadIcon />
        Export key
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Export your answer key?</DialogTitle>
            <DialogDescription>
              Anyone holding this file can read every answer sealed to you, on every form you can read. Put it only in your server’s secret store, never in code or chat. Mitome doesn’t keep a copy and can’t take it back.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={download}>
              <DownloadIcon />
              Download key file
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SecretOnce({ secret, onDone }: { secret: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-2 rounded-xl border border-verified/30 bg-verified/5 p-4 text-sm">
      <p className="font-medium">Signing secret</p>
      <p className="text-muted-foreground">Copy it now: it won’t be shown again. Your server uses it to check that a delivery came from Mitome.</p>
      <div className="flex items-center gap-2 rounded-md border bg-background px-3 py-2">
        <code className="min-w-0 flex-1 truncate font-mono text-xs">{secret}</code>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Copy signing secret"
          onClick={() => {
            void navigator.clipboard.writeText(secret);
            setCopied(true);
          }}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </Button>
      </div>
      <Button variant="outline" size="sm" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}

function WebhookRow({ hook, scope, onToggle, onRemove }: { hook: Webhook; scope: string; onToggle: () => void; onRemove: () => void }) {
  const [open, setOpen] = useState(false);
  const deliveries = useQuery({
    queryKey: ['webhooks', hook.id, 'deliveries'],
    queryFn: () => api<{ deliveries: Delivery[] }>(`/api/webhooks/${hook.id}/deliveries`).then((r) => r.deliveries),
    enabled: open,
    refetchInterval: open ? 10_000 : false,
  });
  const test = useMutation({
    mutationFn: () => api<{ ok: boolean; status: number | null; error: string | null; ms: number }>(`/api/webhooks/${hook.id}/test`, { method: 'POST' }),
  });
  return (
    <li className="p-3">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChevronRightIcon className={cn('size-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-90')} />
          <span className="min-w-0">
            <span className="block truncate font-mono text-xs">{hook.url}</span>
            <span className="text-xs text-muted-foreground">{scope}</span>
          </span>
        </button>
        <Switch checked={hook.enabled} onCheckedChange={onToggle} aria-label={hook.enabled ? 'Pause webhook' : 'Turn webhook on'} />
        <Button variant="ghost" size="icon-sm" aria-label="Delete webhook" onClick={onRemove}>
          <Trash2Icon />
        </Button>
      </div>
      {open && (
        <div className="mt-3 space-y-3 pl-6">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <Button variant="outline" size="sm" onClick={() => test.mutate()} disabled={test.isPending}>
              {test.isPending ? <Spinner /> : <SendIcon />} Send a test
            </Button>
            {test.data ? (
              <span className={cn('flex items-center gap-1.5 text-xs', test.data.ok ? 'text-success' : 'text-destructive')} role="status">
                {test.data.ok ? <CheckIcon className="size-3.5" /> : <XIcon className="size-3.5" />}
                {test.data.ok ? `Your server answered ${test.data.status} in ${test.data.ms} ms` : `Didn’t arrive: ${test.data.error}`}
              </span>
            ) : test.isError ? (
              <span className="text-xs text-destructive">{test.error.message}</span>
            ) : (
              <span className="text-xs text-muted-foreground">A signed webhook.test event, to check your endpoint and its signature check.</span>
            )}
          </div>
          {deliveries.isPending ? (
            <Spinner />
          ) : deliveries.data?.length ? (
            <table className="w-full text-xs">
              <thead className="text-left text-muted-foreground">
                <tr>
                  <th className="py-1 font-medium">When</th>
                  <th className="py-1 font-medium">Event</th>
                  <th className="py-1 font-medium">Result</th>
                  <th className="py-1 font-medium">Tries</th>
                </tr>
              </thead>
              <tbody>
                {deliveries.data.map((d) => (
                  <tr key={d.id} className="border-t">
                    <td className="py-1.5 tabular-nums">{new Date(d.createdAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</td>
                    <td className="py-1.5 font-mono">{d.event}</td>
                    <td className={cn('py-1.5', d.status === 'delivered' ? 'text-success' : d.status === 'failed' ? 'text-destructive' : 'text-muted-foreground')}>
                      {d.status === 'delivered' ? `Delivered (${d.responseStatus})` : d.status === 'failed' ? `Failed${d.responseStatus ? ` (${d.responseStatus})` : ''}` : 'Retrying'}
                      {d.lastError && d.status !== 'delivered' && <span className="block text-muted-foreground">{d.lastError}</span>}
                    </td>
                    <td className="py-1.5 tabular-nums">{d.attempts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-muted-foreground">No deliveries yet. Each recorded answer is sent here once it’s on Midnight.</p>
          )}
        </div>
      )}
    </li>
  );
}
