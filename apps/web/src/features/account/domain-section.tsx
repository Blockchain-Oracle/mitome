import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheckIcon, CheckIcon, CopyIcon, RotateCcwIcon, Trash2Icon } from 'lucide-react';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Spinner } from '@mitome/ui/components/spinner';
import { api, ApiError } from '@/lib/api';

interface DomainView {
  domain: string;
  record: { type: 'TXT'; name: string; value: string };
  verifiedAt: string | null;
  checkedAt: string | null;
}

const domainQuery = { queryKey: ['workspace', 'domain'] as const, queryFn: () => api<{ domain: DomainView | null }>('/api/workspace/domain').then((r) => r.domain) };

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-md border bg-muted/40 px-3 py-2">
      <span className="w-14 shrink-0 text-xs text-muted-foreground">{label}</span>
      <code className="min-w-0 flex-1 truncate font-mono text-xs">{value}</code>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Copy ${label.toLowerCase()}`}
        onClick={() => {
          void navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <CheckIcon /> : <CopyIcon />}
      </Button>
    </div>
  );
}

/**
 * "Published by acme.xyz" on every form: the workspace proves its domain with
 * one DNS record. People answering see who runs the form, checked by Mitome.
 */
export function DomainSection() {
  const queryClient = useQueryClient();
  const { data: domain, isPending } = useQuery(domainQuery);
  const [input, setInput] = useState('');
  const [error, setError] = useState<string | undefined>();
  const onError = (err: unknown) => setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
  const done = (d: DomainView | null) => {
    setError(undefined);
    queryClient.setQueryData(domainQuery.queryKey, d);
  };
  const save = useMutation({ mutationFn: (d: string) => api<{ domain: DomainView }>('/api/workspace/domain', { method: 'PUT', body: { domain: d } }), onSuccess: (r) => done(r.domain), onError });
  const verify = useMutation({ mutationFn: () => api<{ domain: DomainView }>('/api/workspace/domain/verify', { method: 'POST' }), onSuccess: (r) => done(r.domain), onError });
  const remove = useMutation({ mutationFn: () => api('/api/workspace/domain', { method: 'DELETE' }), onSuccess: () => done(null), onError });

  if (isPending) return <Spinner />;

  if (!domain)
    return (
      <form
        className="flex max-w-md gap-2"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          save.mutate(input);
        }}
      >
        <Input value={input} onChange={(e) => setInput(e.target.value)} placeholder="acme.xyz" aria-label="Your domain" />
        <Button type="submit" disabled={!input.trim() || save.isPending}>
          {save.isPending && <Spinner />}
          Add domain
        </Button>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </form>
    );

  return (
    <div className="max-w-xl space-y-4">
      <div className="flex items-center gap-2">
        <span className="font-medium">{domain.domain}</span>
        {domain.verifiedAt ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-verified/10 px-2 py-0.5 text-xs font-medium text-verified">
            <BadgeCheckIcon className="size-3.5" />
            Verified
          </span>
        ) : (
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">Waiting for the DNS record</span>
        )}
        <Button variant="ghost" size="sm" className="ml-auto text-muted-foreground" onClick={() => remove.mutate()} disabled={remove.isPending}>
          <Trash2Icon />
          Remove
        </Button>
      </div>
      {domain.verifiedAt ? (
        <p className="text-sm text-muted-foreground">
          Your forms show “Published by {domain.domain}”. Keep the record in place: Mitome checks it daily, and the badge goes if it’s removed.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">Add this TXT record where you manage {domain.domain}’s DNS, then check it here.</p>
          <div className="space-y-2">
            <CopyField label="Type" value={domain.record.type} />
            <CopyField label="Name" value={domain.record.name} />
            <CopyField label="Value" value={domain.record.value} />
          </div>
          <Button onClick={() => verify.mutate()} disabled={verify.isPending}>
            {verify.isPending ? <Spinner /> : <RotateCcwIcon />}
            Check the record
          </Button>
        </>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
