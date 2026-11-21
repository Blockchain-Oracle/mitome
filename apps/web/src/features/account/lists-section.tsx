import { Fragment, useRef, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AtSignIcon, FileUpIcon, ListIcon, ListMinusIcon, ListPlusIcon, MailIcon, MoreHorizontalIcon, PencilIcon, PlusIcon, Trash2Icon, WalletIcon } from 'lucide-react';
import { fromBase64Url, listEntryHash, toBase64Url } from '@mitome/crypto';
import { normalizeListEntry, type ListKind } from '@mitome/form-schema';
import { Button } from '@mitome/ui/components/button';
import { Input } from '@mitome/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@mitome/ui/components/select';
import { Spinner } from '@mitome/ui/components/spinner';
import { Textarea } from '@mitome/ui/components/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@mitome/ui/components/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@mitome/ui/components/dropdown-menu';
import { Link } from '@tanstack/react-router';
import { api, ApiError } from '@/lib/api';

interface OwnerList {
  id: string;
  kind: ListKind;
  name: string;
  entries: number;
  salt: string;
  updatedAt: string;
  /** Forms whose draft or live version checks against this list. */
  usedBy: { id: string; title: string; status: string }[];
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

/** Hashes entries with the list's salt here in the browser, then adds or removes them in batches. */
async function sendHashes(list: { id: string; salt: string }, entries: string[], method: 'POST' | 'DELETE', onProgress: (s: string) => void) {
  const salt = fromBase64Url(list.salt);
  for (let i = 0; i < entries.length; i += BATCH) {
    const hashes = entries.slice(i, i + BATCH).map((e) => toBase64Url(listEntryHash(salt, e)));
    await api(`/api/lists/${list.id}/entries`, { method, body: { hashes } });
    onProgress(`Hashed and ${method === 'POST' ? 'uploaded' : 'removed'} ${Math.min(i + BATCH, entries.length).toLocaleString()} of ${entries.length.toLocaleString()}`);
  }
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

  const upload = (list: { id: string; salt: string }, entries: string[]) => sendHashes(list, entries, 'POST', setStatus);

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
    onSuccess: () => (setDeleting(undefined), queryClient.invalidateQueries({ queryKey: listsQuery.queryKey })),
  });
  const [editing, setEditing] = useState<{ id: string; mode: 'add' | 'remove' | 'rename' } | undefined>();
  const [deleting, setDeleting] = useState<OwnerList | undefined>();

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
              <Fragment key={l.id}>
              <li className="flex items-center gap-3 p-3">
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{l.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {l.entries.toLocaleString()} {KINDS.find((k) => k.kind === l.kind)!.label.toLowerCase()} · updated {new Date(l.updatedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })}
                  </p>
                </div>
                {l.usedBy.length > 0 && (
                  <span className="hidden text-xs text-muted-foreground sm:inline">
                    {l.usedBy.length === 1 ? 'Used by 1 form' : `Used by ${l.usedBy.length} forms`}
                  </span>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${l.name}`}>
                      <MoreHorizontalIcon />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-48">
                    <DropdownMenuItem onSelect={() => setEditing({ id: l.id, mode: 'add' })}>
                      <ListPlusIcon />
                      Add entries
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setEditing({ id: l.id, mode: 'remove' })} disabled={l.entries === 0}>
                      <ListMinusIcon />
                      Remove entries
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setEditing({ id: l.id, mode: 'rename' })}>
                      <PencilIcon />
                      Rename
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(l)}>
                      <Trash2Icon />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
              {editing?.id === l.id && <EditList key={editing.mode} list={l} mode={editing.mode} onDone={() => setEditing(undefined)} />}
              </Fragment>
            );
          })}
        </ul>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <ListIcon className="size-4" />
          No lists yet. Use one for “email on my list”, “account on my list” or “wallet on my list” checks.
        </p>
      )}

      <Dialog open={!!deleting} onOpenChange={(open) => !open && setDeleting(undefined)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete “{deleting?.name}”?</DialogTitle>
            <DialogDescription>
              {deleting?.usedBy.length
                ? 'These forms check people against this list. Once it’s gone, nobody can pass that check until you choose another list and publish again.'
                : 'The list’s hashed entries are deleted. This can’t be undone.'}
            </DialogDescription>
          </DialogHeader>
          {deleting?.usedBy.length ? (
            <ul className="divide-y rounded-lg border text-sm">
              {deleting.usedBy.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <Link to="/forms/$formId" params={{ formId: f.id }} className="truncate underline-offset-4 hover:underline">
                    {f.title}
                  </Link>
                  <span className="shrink-0 text-xs text-muted-foreground capitalize">{f.status}</span>
                </li>
              ))}
            </ul>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(undefined)}>
              Keep it
            </Button>
            <Button variant="destructive" disabled={remove.isPending} onClick={() => deleting && remove.mutate(deleting.id)}>
              {remove.isPending ? <Spinner /> : <Trash2Icon />}
              Delete list
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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

/** Add or remove entries (hashed here first, like a new list), or rename the list, inside its row. */
function EditList({ list, mode, onDone }: { list: OwnerList; mode: 'add' | 'remove' | 'rename'; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [name, setName] = useState(list.name);
  const [status, setStatus] = useState<string | undefined>();
  const parsed = parseEntries(list.kind, text);
  const save = useMutation({
    mutationFn: async () => {
      if (mode === 'rename') await api(`/api/lists/${list.id}`, { method: 'PATCH', body: { name: name.trim() } });
      else await sendHashes(list, parsed.entries, mode === 'add' ? 'POST' : 'DELETE', setStatus);
    },
    onSuccess: () => (void queryClient.invalidateQueries({ queryKey: listsQuery.queryKey }), onDone()),
  });
  const example = KINDS.find((k) => k.kind === list.kind)!.example;
  return (
    <li className="space-y-2 bg-muted/30 p-3">
      {mode === 'rename' ? (
        <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label="List name" autoFocus />
      ) : (
        <>
          <p className="text-xs text-muted-foreground">
            {mode === 'add' ? 'Entries to add' : 'Entries to remove'}: one per line or a CSV’s first column. Hashed in your browser before they’re sent.
          </p>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder={example} aria-label={mode === 'add' ? 'Entries to add' : 'Entries to remove'} className="font-mono text-xs" autoFocus />
        </>
      )}
      <div className="flex items-center gap-2">
        {mode !== 'rename' && (
          <span className="text-xs text-muted-foreground">
            {status ?? `${parsed.entries.length.toLocaleString()} valid${parsed.skipped ? `, ${parsed.skipped.toLocaleString()} skipped` : ''}`}
          </span>
        )}
        <Button variant="ghost" size="sm" className="ml-auto" onClick={onDone}>
          Cancel
        </Button>
        <Button
          size="sm"
          variant={mode === 'remove' ? 'destructive' : 'default'}
          disabled={save.isPending || (mode === 'rename' ? !name.trim() || name.trim() === list.name : parsed.entries.length === 0)}
          onClick={() => save.mutate()}
        >
          {save.isPending && <Spinner />}
          {mode === 'add' ? 'Add' : mode === 'remove' ? 'Remove' : 'Save name'}
        </Button>
      </div>
      {save.error && <p className="text-sm text-destructive">{save.error instanceof ApiError ? save.error.message : 'Couldn’t save. Try again.'}</p>}
    </li>
  );
}
