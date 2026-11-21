import { useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSignIcon, FileUpIcon, ListIcon, MailIcon, PlusIcon, Trash2Icon, WalletIcon } from 'lucide-react';
import { fromBase64Url, listEntryHash, toBase64Url } from '@mitome/crypto';
import { normalizeListEntry, type ListKind } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@mitome/ui/components/select';
import { Spinner } from '@mitome/ui/components/spinner';
import { Textarea } from '@mitome/ui/components/textarea';
import { api, ApiError } from '@/lib/api';

interface OwnerList {
  id: string;
  kind: ListKind;
  name: string;
  entries: number;
  salt: string;
  updatedAt: string;
}

/** Same key as the editor's list picker, so a new list shows up there at once. */
const listsQuery = { queryKey: ['lists'], queryFn: () => api<{ lists: OwnerList[] }>('/api/lists').then((r) => r.lists) };
const BATCH = 5_000;
const KINDS: { kind: ListKind; label: string; example: string; icon: typeof MailIcon }[] = [
  { kind: 'email', label: 'Emails', example: 'ada@example.com', icon: MailIcon },
  { kind: 'account', label: 'Account handles', example: '@ada (GitHub, Discord or X)', icon: AtSignIcon },
  { kind: 'wallet', label: 'Wallet addresses', example: '0x1234…abcd', icon: WalletIcon },
];

/** Entries from pasted text or a CSV: one per line, first column, header rows skipped. */
function parseEntries(kind: ListKind, text: string) {
  const seen = new Set<string>();
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    const first = line.split(/[,;\t]/)[0]?.replace(/^"|"$/g, '') ?? '';
    if (!first.trim()) continue;
    const v = normalizeListEntry(kind, first);
    if (v) seen.add(v);
    else skipped++;
  }
  return { entries: [...seen], skipped };
}

/**
 * Owner lists for "on my list" checks. Entries are normalised and hashed with
 * the list's own salt here in the browser; Mitome stores only the hashes, and
 * the checker hashes what a person proves the same way to compare.
 */
export function ListsSection() {
  const queryClient = useQueryClient();
  const { data: lists, isPending } = useQuery(listsQuery);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<ListKind>('email');
  const [text, setText] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const fileRef = useRef<HTMLInputElement>(null);
  const parsed = parseEntries(kind, text);

  const upload = async (list: { id: string; salt: string }, entries: string[]) => {
    const salt = fromBase64Url(list.salt);
    for (let i = 0; i < entries.length; i += BATCH) {
      const hashes = entries.slice(i, i + BATCH).map((e) => toBase64Url(listEntryHash(salt, e)));
      await api(`/api/lists/${list.id}/entries`, { body: { hashes } });
      setStatus(`Hashed and uploaded ${Math.min(i + BATCH, entries.length).toLocaleString()} of ${entries.length.toLocaleString()}`);
    }
  };

  const create = useMutation({
    mutationFn: async () => {
      const { list } = await api<{ list: OwnerList }>('/api/lists', { body: { kind, name: name.trim() } });
      await upload(list, parsed.entries);
    },
    onSuccess: () => {
      setName('');
      setText('');
      setError(undefined);
      setStatus(undefined);
      void queryClient.invalidateQueries({ queryKey: listsQuery.queryKey });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : 'Couldn’t save the list. Try again.'),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/api/lists/${id}`, { method: 'DELETE' }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: listsQuery.queryKey }),
  });

  const example = KINDS.find((k) => k.kind === kind)!.example;

  return (
    <div className="max-w-2xl space-y-4">
      {isPending ? (
        <Spinner />
      ) : lists?.length ? (
        <ul className="divide-y rounded-xl border">
          {lists.map((l) => {
            const Icon = KINDS.find((k) => k.kind === l.kind)!.icon;
            return (
              <li key={l.id} className="flex items-center gap-3 p-3">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {l.entries.toLocaleString()} {KINDS.find((k) => k.kind === l.kind)!.label.toLowerCase()} · updated {new Date(l.updatedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                  </p>
                </div>
                <Button variant="ghost" size="icon-sm" aria-label={`Delete ${l.name}`} onClick={() => remove.mutate(l.id)}>
                  <Trash2Icon />
                </Button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ListIcon className="size-4" />
          No lists yet. Use one for “email on my list”, “account on my list” or “wallet on my list” checks.
        </p>
      )}

      <form
        className="space-y-3 rounded-xl border p-4"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <p className="text-sm font-medium">New list</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Beta testers" aria-label="List name" className="flex-1" maxLength={80} />
          <Select value={kind} onValueChange={(v) => setKind(v as ListKind)}>
            <SelectTrigger className="sm:w-48" aria-label="What the list holds">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {KINDS.map((k) => (
                <SelectItem key={k.kind} value={k.kind}>
                  {k.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder={`One per line, for example\n${example}`} aria-label="Entries" className="font-mono text-xs" />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => fileRef.current?.click()}>
            <FileUpIcon />
            Load a CSV or text file
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,text/csv,text/plain"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setText(await f.text());
              e.target.value = '';
            }}
          />
          <span className="text-xs text-muted-foreground">
            {parsed.entries.length.toLocaleString()} valid{parsed.skipped ? `, ${parsed.skipped.toLocaleString()} skipped` : ''}
          </span>
          <Button type="submit" size="sm" className="ml-auto" disabled={!name.trim() || parsed.entries.length === 0 || create.isPending}>
            {create.isPending ? <Spinner /> : <PlusIcon />}
            Save list
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Hashed in your browser before upload. Mitome never receives the list itself.</p>
        {status && <p className="text-xs text-muted-foreground">{status}</p>}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </form>
    </div>
  );
}
